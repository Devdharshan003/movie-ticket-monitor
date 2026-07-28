"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PlaywrightDetector = void 0;
const playwright_1 = require("playwright");
let sharedBrowser = null;
async function getBrowser() {
    if (!sharedBrowser || !sharedBrowser.isConnected()) {
        sharedBrowser = await playwright_1.chromium.launch({
            headless: true,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-blink-features=AutomationControlled',
            ],
        });
    }
    return sharedBrowser;
}
class PlaywrightDetector {
    name = 'playwright';
    async checkAvailability(target) {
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
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                viewport: { width: 1280, height: 800 },
            });
            const page = await context.newPage();
            // Block unnecessary heavy media assets to keep refresh under 30s SLA
            await page.route('**/*.{png,jpg,jpeg,svg,woff,woff2}', (route) => route.abort());
            // Navigate to live URL provided by user
            console.log(`[Playwright Browser] Opening live page: ${target.booking_url}`);
            await page.goto(target.booking_url, { waitUntil: 'domcontentloaded', timeout: 15000 });
            // Extract page title & page body text to confirm live page rendering
            const pageTitle = await page.title();
            const evaluation = await page.evaluate(({ theatreName, auditorium }) => {
                const bodyText = document.body.innerText || '';
                const lowerBody = bodyText.toLowerCase();
                // 1. Check if the requested theatre is present on page
                const hasTheatre = lowerBody.includes(theatreName.toLowerCase()) ||
                    (theatreName.toLowerCase().includes('pvr') && lowerBody.includes('pvr')) ||
                    (theatreName.toLowerCase().includes('inox') && lowerBody.includes('inox'));
                // 2. Check for "Coming Soon", "Notify Me", or "Sold Out"
                const isComingSoon = lowerBody.includes('coming soon') || lowerBody.includes('notify me');
                // 3. Find enabled seat selection or booking buttons
                const clickableElements = Array.from(document.querySelectorAll('button, a, div[role="button"], span'));
                const activeBookingBtn = clickableElements.find((el) => {
                    const text = (el.textContent || '').toLowerCase();
                    const isBookText = text.includes('book') || text.includes('select seats') || text.includes('showtime') || text.includes(auditorium.toLowerCase());
                    const isNotDisabled = !el.disabled && !el.classList.contains('disabled');
                    return isBookText && isNotDisabled;
                });
                const isAvailable = Boolean(hasTheatre && !isComingSoon && activeBookingBtn);
                return {
                    hasTheatre,
                    isComingSoon,
                    isAvailable,
                    snippet: bodyText.substring(0, 150).replace(/\s+/g, ' '),
                };
            }, { theatreName: target.theatre_name, auditorium: target.auditorium });
            const latencyMs = Date.now() - startTime;
            await context.close();
            let details = `Rendered "${pageTitle}". `;
            if (evaluation.isAvailable) {
                details += `BOOKING IS LIVE for ${target.theatre_name}! Active seat selection button detected.`;
            }
            else if (evaluation.isComingSoon) {
                details += `Theatre detected, but show status is 'Coming Soon' / Not yet open.`;
            }
            else if (!evaluation.hasTheatre) {
                details += `Showtimes page rendered. Theatre '${target.theatre_name}' is not yet listed for this date.`;
            }
            else {
                details += `Page rendered. Show listed but seat selection is currently closed.`;
            }
            return {
                available: evaluation.isAvailable,
                modeUsed: 'playwright',
                latencyMs,
                details,
            };
        }
        catch (error) {
            if (context) {
                await context.close().catch(() => { });
            }
            return {
                available: false,
                modeUsed: 'playwright',
                latencyMs: Date.now() - startTime,
                details: `Playwright browser error: ${error.message}`,
                error: error.message,
            };
        }
    }
}
exports.PlaywrightDetector = PlaywrightDetector;
