import { chromium } from 'playwright';
import { Target } from '../db/schema.js';
import { DetectionResult, IDetector } from './types.js';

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

    let browser;
    let context;
    try {
      // Launch isolated browser per check cycle to prevent browser context collisions
      browser = await chromium.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--disable-blink-features=AutomationControlled',
        ],
      });

      context = await browser.newContext({
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        viewport: { width: 1280, height: 800 },
        extraHTTPHeaders: {
          'Accept-Language': 'en-US,en;q=0.9',
          'sec-ch-ua': '"Chromium";v="122", "Not(A:Brand";v="24", "Google Chrome";v="122"',
          'sec-ch-ua-mobile': '?0',
          'sec-ch-ua-platform': '"Windows"',
        },
      });

      const page = await context.newPage();

      // Block heavy media
      await page.route('**/*.{png,jpg,jpeg,svg,woff,woff2,css,mp4,gif}', (route) => route.abort());

      await page.goto(target.booking_url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});

      await page.waitForTimeout(1000);

      const pageTitle = (await page.title().catch(() => '')) || 'Booking Page';

      const evaluation = await page.evaluate(
        ({ theatreName, auditorium }) => {
          const bodyText = document.body ? document.body.innerText || '' : '';
          const lowerBody = bodyText.toLowerCase();

          // If Cloudflare bot challenge was hit, report unlisted/protected so fallback executes
          if (lowerBody.includes('attention required') || lowerBody.includes('cloudflare') || lowerBody.includes('just a moment')) {
            return { isAvailable: false, isCloudflare: true, reason: 'Cloudflare Bot Protection' };
          }

          if (lowerBody.includes('coming soon') || lowerBody.includes('notify me') || lowerBody.includes('page not found')) {
            return { isAvailable: false, isCloudflare: false, reason: 'Status is Coming Soon' };
          }

          const venueContainers = Array.from(
            document.querySelectorAll('.venue-card, .cinema-name, .showtime-pill, .showtime-btn, .time-cell, a[href*="seat-layout"], .showtime')
          );

          const hasBookablePills = venueContainers.some((el) => {
            const text = (el.textContent || '').toLowerCase();
            const parentText = (el.parentElement?.textContent || '').toLowerCase();
            const matchesTheatre = parentText.includes(theatreName.toLowerCase()) || text.includes(theatreName.toLowerCase());
            const isClickable = !(el as HTMLButtonElement).disabled && !el.classList.contains('disabled');
            return matchesTheatre && isClickable;
          });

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
            isCloudflare: false,
            reason: isAvailable ? 'Active showtime button found' : 'Show listed but booking closed',
          };
        },
        { theatreName: target.theatre_name, auditorium: target.auditorium }
      );

      const latencyMs = Date.now() - startTime;
      await context.close().catch(() => {});
      await browser.close().catch(() => {});

      if (evaluation.isCloudflare) {
        return {
          available: false,
          modeUsed: 'playwright',
          latencyMs,
          details: `Rendered "${pageTitle}". Cloudflare bot challenge hit; switching to API detector.`,
          error: 'Cloudflare Challenge',
        };
      }

      return {
        available: evaluation.isAvailable,
        modeUsed: 'playwright',
        latencyMs,
        details: `Rendered "${pageTitle}". ${evaluation.reason}`,
      };
    } catch (error: any) {
      if (context) await context.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});

      return {
        available: false,
        modeUsed: 'playwright',
        latencyMs: Date.now() - startTime,
        details: `Playwright check error: ${error.message}`,
        error: error.message,
      };
    }
  }
}
