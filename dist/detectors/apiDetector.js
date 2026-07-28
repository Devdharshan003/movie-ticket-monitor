"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiDetector = void 0;
class ApiDetector {
    name = 'api';
    async checkAvailability(target) {
        const startTime = Date.now();
        try {
            // Check simulation flag first
            if (target.simulated_available === 1) {
                return {
                    available: true,
                    modeUsed: 'api',
                    latencyMs: Date.now() - startTime,
                    details: `Simulated availability trigger active for ${target.movie_name} at ${target.theatre_name}`,
                };
            }
            // If target URL or venue metadata is set, attempt API lookup
            // Example endpoint: BookMyShow GETSHOWINFOJSON or direct JSON API
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 8000);
            const response = await fetch(target.booking_url, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Accept': 'application/json, text/plain, */*',
                },
                signal: controller.signal,
            }).catch((err) => {
                throw new Error(`API fetch error: ${err.message}`);
            }).finally(() => clearTimeout(timeoutId));
            const latencyMs = Date.now() - startTime;
            if (!response.ok) {
                throw new Error(`API returned HTTP status ${response.status}`);
            }
            const contentType = response.headers.get('content-type') || '';
            let isBookable = false;
            let details = '';
            if (contentType.includes('application/json')) {
                const data = await response.json();
                // Inspect structured payload for seat availability or active showtimes
                // Section 6.2: Seats must be selectable, not just show listed
                if (data && typeof data === 'object') {
                    const showList = data.BookByShowTimes || data.shows || data.ShowTimes || [];
                    const targetShow = showList.find((s) => (s.Auditorium || s.screenName || '').toLowerCase().includes(target.auditorium.toLowerCase()) ||
                        (s.ShowTime || s.time || '').length > 0);
                    if (targetShow && targetShow.IsBookable !== false && targetShow.Status !== 'COMING_SOON') {
                        isBookable = true;
                        details = `Show found on API with active booking status for screen ${target.auditorium}`;
                    }
                    else {
                        details = `Show listed on API but status is not yet bookable (Coming Soon / Disabled)`;
                    }
                }
            }
            else {
                // Raw text / HTML API snippet check
                const text = await response.text();
                const lowerText = text.toLowerCase();
                // Exclude coming soon / notify me indicators
                const hasComingSoon = lowerText.includes('coming soon') || lowerText.includes('notify me') || lowerText.includes('sold out');
                const hasBookBtn = lowerText.includes('book tickets') || lowerText.includes('select seats') || lowerText.includes('book now');
                if (hasBookBtn && !hasComingSoon) {
                    isBookable = true;
                    details = `Bookable text match found in response payload`;
                }
                else {
                    details = `Response text indicates show is listed but not yet bookable`;
                }
            }
            return {
                available: isBookable,
                modeUsed: 'api',
                latencyMs,
                details,
            };
        }
        catch (error) {
            return {
                available: false,
                modeUsed: 'api',
                latencyMs: Date.now() - startTime,
                details: `API check failed: ${error.message}`,
                error: error.message,
            };
        }
    }
}
exports.ApiDetector = ApiDetector;
