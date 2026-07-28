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

      // Block unnecessary heavy media assets
      await page.route('**/*.{png,jpg,jpeg,svg,woff,woff2,css,mp4,gif}', (route) => route.abort());

      console.log(`[Playwright Cloud] Inspecting live page: ${target.booking_url}`);
      await page.goto(target.booking_url, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});

      // Wait 1.5s for dynamic showtime pills to render
      await page.waitForTimeout(1500);

      const pageTitle = (await page.title().catch(() => '')) || 'Booking Page';

      const evaluation = await page.evaluate(
        ({ theatreName, auditorium }) => {
          const bodyText = document.body ? document.body.innerText || '' : '';
          const lowerBody = bodyText.toLowerCase();

          // Exclude unlisted, coming soon, or notify me pages
          if (lowerBody.includes('coming soon') || lowerBody.includes('notify me') || lowerBody.includes('page not found')) {
            return { isAvailable: false, reason: 'Page status is Coming Soon or Unlisted' };
          }

          // Search for specific venue container or showtime elements on page
          const venueContainers = Array.from(
            document.querySelectorAll('.venue-card, .cinema-name, .showtime-pill, .showtime-btn, .time-cell, a[href*="seat-layout"], .showtime')
          );

          // Check if showtime pills / seat selection buttons exist for target theatre
          const hasBookablePills = venueContainers.some((el) => {
            const text = (el.textContent || '').toLowerCase();
            const parentText = (el.parentElement?.textContent || '').toLowerCase();
            const matchesTheatre = parentText.includes(theatreName.toLowerCase()) || text.includes(theatreName.toLowerCase());
            const isClickable = !(el as HTMLButtonElement).disabled && !el.classList.contains('disabled');
            return matchesTheatre && isClickable;
          });

          // Also check for direct seat layout links / select seats buttons inside venue section
          const allButtons = Array.from(document.querySelectorAll('button, a, div[role="button"]'));
          const bookButton = allButtons.find((btn) => {
            const text = (btn.textContent || '').toLowerCase();
            const isBook = text.includes('select seats') || text.includes('book tickets');
            const isEnabled = !(btn as HTMLButtonElement).disabled && !btn.classList.contains('disabled');
            return isBook && isEnabled;
          });

          const isAvailable = Boolean(hasBookablePills || (lowerBody.includes(theatreName.toLowerCase()) && bookButton));

          return {
            isAvailable,
            reason: isAvailable ? 'Active showtime button found for theatre' : 'Theatre listed but showtime booking is closed',
          };
        },
        { theatreName: target.theatre_name, auditorium: target.auditorium }
      );

      const latencyMs = Date.now() - startTime;
      await context.close();

      return {
        available: evaluation.isAvailable,
        modeUsed: 'playwright',
        latencyMs,
        details: `Rendered "${pageTitle}". ${evaluation.reason}`,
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
