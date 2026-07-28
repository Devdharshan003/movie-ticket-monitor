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

      // Block unnecessary heavy media assets
      await page.route('**/*.{png,jpg,jpeg,svg,woff,woff2,css,mp4,gif}', (route) => route.abort());

      console.log(`[Playwright Cloud] Inspecting live showtimes: ${target.booking_url}`);
      await page.goto(target.booking_url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});

      // Wait 1.5 seconds for showtime pills to render
      await page.waitForTimeout(1500);

      const pageTitle = (await page.title().catch(() => '')) || 'Booking Page';

      const evaluation = await page.evaluate(
        ({ theatreName, auditorium }) => {
          const bodyText = document.body ? document.body.innerText || '' : '';
          const lowerBody = bodyText.toLowerCase();

          // 1. Check if page returned Cloudflare bot challenge
          if (lowerBody.includes('attention required') || lowerBody.includes('cloudflare') || lowerBody.includes('just a moment')) {
            return { isAvailable: false, isCloudflare: true, reason: 'Cloudflare Bot Protection' };
          }

          // 2. Check for Coming Soon or Notify Me
          if (lowerBody.includes('coming soon') || lowerBody.includes('notify me') || lowerBody.includes('page not found')) {
            return { isAvailable: false, isCloudflare: false, reason: 'Status is Coming Soon or Unlisted' };
          }

          // 3. Find theatre section container matching requested theatre name
          // PVR & BookMyShow render theatre cards as blocks (e.g., .cinema-name, .venue-card, .list-item, div)
          const allElements = Array.from(document.querySelectorAll('div, section, li, article'));
          
          const targetTheatreBlock = allElements.find((el) => {
            const headingText = (el.querySelector('h1, h2, h3, h4, .cinema-name, .venue-name, a')?.textContent || '').toLowerCase();
            return headingText.includes(theatreName.toLowerCase()) || 
                   (theatreName.toLowerCase().includes('pvr') && headingText.includes('pvr') && headingText.includes('vr')) ||
                   (theatreName.toLowerCase().includes('inox') && headingText.includes('inox') && headingText.includes('marina'));
          });

          // 4. Search for active showtime pills (time boxes like 09:00 AM, 12:30 PM, PXL, BIG PIX)
          const searchScope = targetTheatreBlock || document.body;
          const showtimePills = Array.from(
            searchScope.querySelectorAll('a, button, div[class*="showtime"], div[class*="time"], div[class*="pill"], .time-cell, .showtime-btn')
          );

          const activeShowtime = showtimePills.find((pill) => {
            const text = (pill.textContent || '').trim().toLowerCase();
            
            // Check if pill contains time pattern (e.g. 09:00 AM, 12:30 PM, or screen format PXL / BIG PIX / 3D)
            const hasTimeOrFormat = /\d{1,2}:\d{2}/.test(text) || text.includes('pxl') || text.includes('big pix') || text.includes('3d') || text.includes('imax');
            
            // Check if element is active (not disabled, not sold-out class, not grayed out)
            const isNotDisabled = !(pill as HTMLButtonElement).disabled && 
                                  !pill.classList.contains('disabled') && 
                                  !pill.classList.contains('sold-out') &&
                                  !pill.classList.contains('lapsed');

            return hasTimeOrFormat && isNotDisabled;
          });

          const isAvailable = Boolean(activeShowtime);

          return {
            isAvailable,
            isCloudflare: false,
            reason: isAvailable
              ? `Active showtime pill detected for ${theatreName}`
              : `Theatre '${theatreName}' found on page, but showtime pills are not active/bookable yet.`,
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
          details: `Rendered "${pageTitle}". Cloudflare bot challenge hit; retrying.`,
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
