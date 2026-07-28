"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DetectorManager = void 0;
const index_js_1 = require("../db/index.js");
const apiDetector_js_1 = require("./apiDetector.js");
const playwrightDetector_js_1 = require("./playwrightDetector.js");
class DetectorManager {
    apiDetector = new apiDetector_js_1.ApiDetector();
    playwrightDetector = new playwrightDetector_js_1.PlaywrightDetector();
    async executeCheck(target) {
        // 1. Try preferred mode recorded on target (or API first)
        let primaryDetector = target.detection_mode === 'playwright'
            ? this.playwrightDetector
            : this.apiDetector;
        let fallbackDetector = primaryDetector === this.apiDetector
            ? this.playwrightDetector
            : this.apiDetector;
        let result = await primaryDetector.checkAvailability(target);
        // If primary failed due to network/parsing error, execute fallback tier
        if (result.error && !result.available) {
            console.log(`[DetectorManager] Primary detector '${primaryDetector.name}' failed for target ${target.id}: ${result.error}. Trying fallback '${fallbackDetector.name}'...`);
            const fallbackResult = await fallbackDetector.checkAvailability(target);
            if (!fallbackResult.error) {
                // Fallback succeeded! Update detection mode in DB so dashboard surfaces active mode
                index_js_1.TargetRepository.setDetectionMode(target.id, fallbackDetector.name);
                return fallbackResult;
            }
        }
        // Update active detection mode on target record if changed
        if (target.detection_mode !== result.modeUsed) {
            index_js_1.TargetRepository.setDetectionMode(target.id, result.modeUsed);
        }
        return result;
    }
}
exports.DetectorManager = DetectorManager;
