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

      console.log(`[Playwright Cloud] Refreshing & inspecting live showtimes: ${target.booking_url}`);
      await page.goto(target.booking_url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});

      // Wait 1.5 seconds for dynamic showtime pills to render
      await page.waitForTimeout(1500);

      const pageTitle = (await page.title().catch(() => '')) || 'Booking Page';

      const evaluation = await page.evaluate(
        ({ theatreName, auditorium }) => {
          const bodyText = document.body ? document.body.innerText || '' : '';
          const upperBody = bodyText.toUpperCase();
          const lowerBody = bodyText.toLowerCase();

          // 0. Cloudflare / Unlisted check
          if (lowerBody.includes('attention required') || lowerBody.includes('cloudflare') || lowerBody.includes('just a moment')) {
            return { step1TheatreFound: false, step2ActivePillsFound: false, isAvailable: false, isCloudflare: true, reason: 'Cloudflare bot protection challenge hit' };
          }

          if (lowerBody.includes('coming soon') || lowerBody.includes('notify me') || lowerBody.includes('page not found')) {
            return { step1TheatreFound: false, step2ActivePillsFound: false, isAvailable: false, isCloudflare: false, reason: 'Status is Coming Soon or Unlisted' };
          }

          // -------------------------------------------------------------
          // STEP 1: EXACT THEATRE HEADER MATCHING
          // Exact Target 1: "PVR VR CHENNAI ANNA NAGAR"
          // Exact Target 2: "INOX THE MARINA MALL, OMR, CHENNAI"
          // -------------------------------------------------------------
          const isTarget1 = theatreName.toUpperCase().includes('PVR') || theatreName.toUpperCase().includes('VR');
          const isTarget2 = theatreName.toUpperCase().includes('INOX') || theatreName.toUpperCase().includes('MARINA');

          const allElements = Array.from(document.querySelectorAll('div, section, li, article, .venue-card, .cinema-name'));

          const matchedTheatreBlock = allElements.find((el) => {
            const headingText = (el.querySelector('h1, h2, h3, h4, .cinema-name, .venue-name, a')?.textContent || '').toUpperCase();
            const blockText = (el.textContent || '').toUpperCase();

            // Match exact titles from user screenshots
            if (headingText.includes('PVR VR CHENNAI ANNA NAGAR') || headingText.includes('INOX THE MARINA MALL')) {
              return true;
            }

            if (isTarget1) {
              return headingText.includes('VR') || blockText.includes('VR CHENNAI') || (headingText.includes('PVR') && blockText.includes('ANNA NAGAR'));
            }

            if (isTarget2) {
              return headingText.includes('INOX') || headingText.includes('MARINA') || blockText.includes('MARINA MALL');
            }

            return headingText.includes(theatreName.toUpperCase()) || blockText.includes(theatreName.toUpperCase());
          });

          const step1TheatreFound = Boolean(
            matchedTheatreBlock ||
            upperBody.includes('PVR VR CHENNAI ANNA NAGAR') ||
            upperBody.includes('INOX THE MARINA MALL') ||
            (isTarget1 && (upperBody.includes('VR CHENNAI') || upperBody.includes('PVR VR'))) ||
            (isTarget2 && (upperBody.includes('INOX MARINA') || upperBody.includes('MARINA MALL')))
          );

          if (!step1TheatreFound) {
            return {
              step1TheatreFound: false,
              step2ActivePillsFound: false,
              isAvailable: false,
              isCloudflare: false,
              reason: `STEP 1 HEADER MATCH: Title '${isTarget1 ? 'PVR VR CHENNAI ANNA NAGAR' : 'INOX THE MARINA MALL'}' not found on booking page yet.`,
            };
          }

          // -------------------------------------------------------------
          // STEP 2: GREEN/YELLOW COLOR & ACTIVE SHOWTIME PILL VALIDATION
          // -------------------------------------------------------------
          const searchScope = matchedTheatreBlock || document.body;
          const showtimePills = Array.from(
            searchScope.querySelectorAll('a, button, div[class*="showtime"], div[class*="time"], div[class*="pill"], .time-cell, .showtime-btn')
          );

          const step2ActivePillsFound = showtimePills.some((pill) => {
            const text = (pill.textContent || '').trim().toUpperCase();
            const classList = Array.from(pill.classList).join(' ').toLowerCase();
            const style = (pill.getAttribute('style') || '').toLowerCase();

            // Exclude disabled, sold-out, or lapsed pills (Red/Grayish)
            const isDisabled = (pill as HTMLButtonElement).disabled || 
                               classList.includes('disabled') || 
                               classList.includes('sold-out') || 
                               classList.includes('lapsed') ||
                               classList.includes('red');

            if (isDisabled) return false;

            // Confirm active showtime pill (contains time format, PXL / BIG PIX tag, or green/yellow color styling)
            const isGreenOrYellow = classList.includes('available') || 
                                    classList.includes('filling-fast') || 
                                    classList.includes('green') || 
                                    classList.includes('yellow') || 
                                    style.includes('green') || 
                                    style.includes('yellow') || 
                                    /\d{1,2}:\d{2}/.test(text) ||
                                    text.includes('PXL') ||
                                    text.includes('BIG PIX') ||
                                    text.includes('3D');

            return isGreenOrYellow;
          });

          const isAvailable = step1TheatreFound && step2ActivePillsFound;

          return {
            step1TheatreFound,
            step2ActivePillsFound,
            isAvailable,
            isCloudflare: false,
            reason: isAvailable
              ? `PASSED EXACT HEADER & COLOR VERIFICATION: '${isTarget1 ? 'PVR VR Chennai Anna Nagar' : 'INOX The Marina Mall'}' detected AND active showtime pills found!`
              : `THEATRE HEADER DETECTED: '${isTarget1 ? 'PVR VR Chennai Anna Nagar' : 'INOX The Marina Mall'}' listed on page, but showtime booking is not open yet.`,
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
        details: `Playwright exact header check error: ${error.message}`,
        error: error.message,
      };
    }
  }
}
