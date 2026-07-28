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
          const lowerBody = bodyText.toLowerCase();

          // 0. Cloudflare / Unlisted check
          if (lowerBody.includes('attention required') || lowerBody.includes('cloudflare') || lowerBody.includes('just a moment')) {
            return { step1TheatreFound: false, step2ActivePillsFound: false, isAvailable: false, isCloudflare: true, reason: 'Cloudflare bot protection challenge hit' };
          }

          if (lowerBody.includes('coming soon') || lowerBody.includes('notify me') || lowerBody.includes('page not found')) {
            return { step1TheatreFound: false, step2ActivePillsFound: false, isAvailable: false, isCloudflare: false, reason: 'Page status is Coming Soon or Unlisted' };
          }

          // -------------------------------------------------------------
          // STEP 1 VERIFICATION: Check if Theatre Name & Auditorium exist on page
          // -------------------------------------------------------------
          const targetLower = theatreName.toLowerCase();
          const auditoriumLower = auditorium.toLowerCase();

          // Search all DOM elements for theatre title header or block
          const allBlocks = Array.from(document.querySelectorAll('div, section, li, article, .venue-card, .cinema-name'));
          
          const theatreContainer = allBlocks.find((el) => {
            const text = (el.textContent || '').toLowerCase();
            const headingText = (el.querySelector('h1, h2, h3, h4, .cinema-name, .venue-name, a')?.textContent || '').toLowerCase();
            
            const matchesPVR = targetLower.includes('pvr') && (headingText.includes('vr') || text.includes('vr chennai'));
            const matchesINOX = targetLower.includes('inox') && (headingText.includes('marina') || text.includes('marina mall'));
            const matchesDirect = headingText.includes(targetLower) || text.includes(targetLower);

            return matchesPVR || matchesINOX || matchesDirect;
          });

          const step1TheatreFound = Boolean(theatreContainer || lowerBody.includes(targetLower) || (targetLower.includes('pvr') && lowerBody.includes('vr chennai')) || (targetLower.includes('inox') && lowerBody.includes('marina mall')));

          if (!step1TheatreFound) {
            return {
              step1TheatreFound: false,
              step2ActivePillsFound: false,
              isAvailable: false,
              isCloudflare: false,
              reason: `STEP 1 FAILED: Theatre '${theatreName}' is not yet listed on the booking page.`,
            };
          }

          // -------------------------------------------------------------
          // STEP 2 VERIFICATION: Color / Active Showtime Pill Validation
          // (Green = Available, Yellow = Filling Fast; Ignore Red / Lapsed / Disabled)
          // -------------------------------------------------------------
          const searchScope = theatreContainer || document.body;
          const showtimePills = Array.from(
            searchScope.querySelectorAll('a, button, div[class*="showtime"], div[class*="time"], div[class*="pill"], .time-cell, .showtime-btn')
          );

          const step2ActivePillsFound = showtimePills.some((pill) => {
            const text = (pill.textContent || '').trim().toLowerCase();
            const classList = Array.from(pill.classList).join(' ').toLowerCase();
            const style = (pill.getAttribute('style') || '').toLowerCase();

            // Check if element is disabled, lapsed, or sold-out (Red/Grayish)
            const isDisabled = (pill as HTMLButtonElement).disabled || 
                               classList.includes('disabled') || 
                               classList.includes('sold-out') || 
                               classList.includes('lapsed') ||
                               classList.includes('red');

            if (isDisabled) return false;

            // Confirm element is active (contains showtime time, format tag like PXL/BIG PIX, or green/yellow color indicator)
            const isGreenOrYellowPill = classList.includes('available') || 
                                         classList.includes('filling-fast') || 
                                         classList.includes('green') || 
                                         classList.includes('yellow') || 
                                         style.includes('green') || 
                                         style.includes('yellow') || 
                                         style.includes('09:00') ||
                                         /\d{1,2}:\d{2}/.test(text) ||
                                         text.includes('pxl') ||
                                         text.includes('big pix');

            return isGreenOrYellowPill;
          });

          // Final Availability Decision: Both Step 1 (Theatre Listed) & Step 2 (Active Showtime Pills) must pass
          const isAvailable = step1TheatreFound && step2ActivePillsFound;

          return {
            step1TheatreFound,
            step2ActivePillsFound,
            isAvailable,
            isCloudflare: false,
            reason: isAvailable
              ? `PASSED 2-STEP VERIFICATION: Theatre '${theatreName}' (${auditorium}) is listed AND active green/yellow showtime pills detected!`
              : `STEP 1 PASSED: Theatre '${theatreName}' is listed, but showtime pills are not active/bookable yet.`,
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
        details: `Playwright 2-step check error: ${error.message}`,
        error: error.message,
      };
    }
  }
}
