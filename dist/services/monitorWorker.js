"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MonitorWorker = void 0;
const config_js_1 = require("../config.js");
const index_js_1 = require("../db/index.js");
const detectorManager_js_1 = require("../detectors/detectorManager.js");
const notifier_js_1 = require("./notifier.js");
class MonitorWorker {
    detectorManager = new detectorManager_js_1.DetectorManager();
    notifierService = new notifier_js_1.NotifierService();
    activeLoops = new Map();
    /**
     * Starts monitoring all active targets in parallel.
     */
    start() {
        console.log('[MonitorWorker] Starting Ticket Availability Monitor Engine...');
        this.refreshWorkerLoops();
        // Periodically inspect DB for new or resumed targets (every 10s)
        setInterval(() => {
            this.refreshWorkerLoops();
        }, 10000);
    }
    /**
     * Spawns independent parallel async loops for active targets
     */
    refreshWorkerLoops() {
        const activeTargets = index_js_1.TargetRepository.getActiveTargets();
        for (const target of activeTargets) {
            if (!this.activeLoops.get(target.id)) {
                this.activeLoops.set(target.id, true);
                // Fire concurrent independent loop for target
                this.runTargetLoop(target.id).catch((err) => {
                    console.error(`[MonitorWorker] Uncaught error in loop for target ${target.id}:`, err);
                });
            }
        }
    }
    /**
     * Independent infinite loop per target (PRD Section 6.1)
     */
    async runTargetLoop(targetId) {
        console.log(`[MonitorWorker] 🟢 Launched parallel monitoring loop for target: ${targetId}`);
        while (true) {
            // Re-fetch current target state from DB to check if paused, deleted, or already notified
            const target = index_js_1.TargetRepository.getById(targetId);
            if (!target || target.status !== 'checking') {
                console.log(`[MonitorWorker] 🛑 Stopping loop for target ${targetId} (status: ${target?.status || 'deleted'})`);
                this.activeLoops.delete(targetId);
                break;
            }
            const checkedAt = new Date().toISOString();
            let detectionResult;
            try {
                // Execute availability detection (API first -> Playwright fallback)
                detectionResult = await this.detectorManager.executeCheck(target);
                // Record poll check log in database
                index_js_1.CheckRepository.add({
                    target_id: target.id,
                    checked_at: checkedAt,
                    available: detectionResult.available ? 1 : 0,
                    mode_used: detectionResult.modeUsed,
                    latency_ms: detectionResult.latencyMs,
                    details: detectionResult.details,
                    error: detectionResult.error || null,
                });
                console.log(`[CHECK] ${target.movie_name} @ ${target.theatre_name} | Mode: ${detectionResult.modeUsed.toUpperCase()} | Available: ${detectionResult.available ? '✅ YES' : '❌ NO'} | Latency: ${detectionResult.latencyMs}ms`);
                // Double check duplicate prevention: if available AND target is still status = 'checking'
                if (detectionResult.available && target.status === 'checking') {
                    console.log(`[MonitorWorker] 🎉 TICKET DETECTED! Updating target status to 'notified' and dispatching alerts...`);
                    // Section 6.6: Mark as notified immediately in DB so no duplicate alerts can ever fire
                    const notifiedAt = new Date().toISOString();
                    index_js_1.TargetRepository.updateStatus(target.id, 'notified', notifiedAt);
                    // Dispatch voice calls & SMS alerts
                    await this.notifierService.notifyAvailability(target);
                    // Stop checking this target permanently
                    this.activeLoops.delete(targetId);
                    break;
                }
            }
            catch (err) {
                console.error(`[MonitorWorker] Transient check error for target ${targetId}:`, err.message);
                index_js_1.CheckRepository.add({
                    target_id: target.id,
                    checked_at: checkedAt,
                    available: 0,
                    mode_used: target.detection_mode,
                    latency_ms: 0,
                    details: `Worker loop catch error`,
                    error: err.message,
                });
            }
            // Calculate sleep interval with randomized jitter (e.g. 25 - 35 seconds) (PRD Section 13)
            const baseIntervalMs = config_js_1.config.POLL_INTERVAL_SECONDS * 1000;
            const jitterMs = Math.floor(Math.random() * 10000) - 5000; // -5s to +5s jitter
            const sleepTimeMs = Math.max(5000, baseIntervalMs + jitterMs);
            await new Promise((resolve) => setTimeout(resolve, sleepTimeMs));
        }
    }
}
exports.MonitorWorker = MonitorWorker;
