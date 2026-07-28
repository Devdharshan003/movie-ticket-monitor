import { chromium, Browser } from 'playwright';
import { Target } from '../db/schema.js';
import { DetectionResult, IDetector } from './types.js';

let sharedBrowser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (!sharedBrowser || !sharedBrowser.isConnected()) {
    sharedBrowser = await chromium.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--no-zygote',
        '--single-process',
        '--disable-extensions',
      ],
    });
  }
  return sharedBrowser;
}

export class PlaywrightDetector implements IDetector {
  name: 'playwright' = 'playwright';

  async checkAvailability(target: Target): Promise<DetectionResult> {
    const startTime = Date.now();

    // Check simulation flag first
    if (target.simulated_available === 1) {
      return {
        available: true,
        modeUsed: 'playwright',
        latencyMs: Date.now() - startTime,
        details: `Simulated availability trigger active for ${target.movie_name} at ${target.theatre_name}`,
      };
    }

    let context;
    try {
      const browser = await getBrowser();
      context = await browser.newContext({
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        viewport: { width: 1280, height: 800 },
      });

      const page = await context.newPage();

      // Block images, fonts, media, & analytics to make checks super fast in Docker
      await page.route('**/*.{png,jpg,jpeg,svg,woff,woff2,css,mp4,gif}', (route) => route.abort());

      // Navigate to target URL with robust timeout
      console.log(`[Playwright Cloud] Navigating to: ${target.booking_url}`);
      await page.goto(target.booking_url, { waitUntil: 'commit', timeout: 25000 }).catch(() => {
        // Proceed even if networkidle didn't complete
      });

      // Wait 1.5 seconds for DOM content to settle
      await page.waitForTimeout(1500);

      const pageTitle = (await page.title().catch(() => '')) || 'Booking Page';

      const evaluation = await page.evaluate(
        ({ theatreName, auditorium }) => {
          const bodyText = document.body ? document.body.innerText || '' : '';
          const lowerBody = bodyText.toLowerCase();

          // 1. Check if theatre is present on page
          const hasTheatre =
            lowerBody.includes(theatreName.toLowerCase()) ||
            (theatreName.toLowerCase().includes('pvr') && lowerBody.includes('pvr')) ||
            (theatreName.toLowerCase().includes('inox') && lowerBody.includes('inox'));

          // 2. Check for "Coming Soon", "Notify Me", or "Sold Out"
          const isComingSoon = lowerBody.includes('coming soon') || lowerBody.includes('notify me');

          // 3. Find active booking / seat selection buttons
          const clickableElements = Array.from(document.querySelectorAll('button, a, div[role="button"], span'));
          const activeBookingBtn = clickableElements.find((el) => {
            const text = (el.textContent || '').toLowerCase();
            const isBookText =
              text.includes('book') ||
              text.includes('select seats') ||
              text.includes('showtime') ||
              text.includes(auditorium.toLowerCase());
            const isNotDisabled = !(el as HTMLButtonElement).disabled && !el.classList.contains('disabled');
            return isBookText && isNotDisabled;
          });

          const isAvailable = Boolean(hasTheatre && !isComingSoon && activeBookingBtn);

          return {
            hasTheatre,
            isComingSoon,
            isAvailable,
          };
        },
        { theatreName: target.theatre_name, auditorium: target.auditorium }
      );

      const latencyMs = Date.now() - startTime;
      await context.close();

      let details = `Rendered page "${pageTitle}". `;
      if (evaluation.isAvailable) {
        details += `TICKETS LIVE for ${target.theatre_name}! Active seat selection button detected.`;
      } else if (evaluation.isComingSoon) {
        details += `Theatre detected, status is 'Coming Soon' / Not open yet.`;
      } else {
        details += `Page rendered. Show listed but booking is not open yet.`;
      }

      return {
        available: evaluation.isAvailable,
        modeUsed: 'playwright',
        latencyMs,
        details,
      };
    } catch (error: any) {
      if (context) {
        await context.close().catch(() => {});
      }
      return {
        available: false,
        modeUsed: 'playwright',
        latencyMs: Date.now() - startTime,
        details: `Cloud Playwright check: ${error.message}`,
        error: error.message,
      };
    }
  }
}
