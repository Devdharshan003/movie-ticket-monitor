import { config } from '../config.js';
import { CheckRepository, Target, TargetRepository } from '../db/index.js';
import { DetectorManager } from '../detectors/detectorManager.js';
import { NotifierService } from './notifier.js';

export class MonitorWorker {
  private detectorManager = new DetectorManager();
  private notifierService = new NotifierService();
  private activeLoops: Map<string, boolean> = new Map();

  /**
   * Starts monitoring all active targets in parallel.
   */
  start(): void {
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
  private refreshWorkerLoops(): void {
    const activeTargets = TargetRepository.getActiveTargets();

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
  private async runTargetLoop(targetId: string): Promise<void> {
    console.log(`[MonitorWorker] 🟢 Launched parallel monitoring loop for target: ${targetId}`);

    while (true) {
      // Re-fetch current target state from DB to check if paused, deleted, or already notified
      const target = TargetRepository.getById(targetId);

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
        CheckRepository.add({
          target_id: target.id,
          checked_at: checkedAt,
          available: detectionResult.available ? 1 : 0,
          mode_used: detectionResult.modeUsed,
          latency_ms: detectionResult.latencyMs,
          details: detectionResult.details,
          error: detectionResult.error || null,
        });

        console.log(
          `[CHECK] ${target.movie_name} @ ${target.theatre_name} | Mode: ${detectionResult.modeUsed.toUpperCase()} | Available: ${detectionResult.available ? '✅ YES' : '❌ NO'} | Latency: ${detectionResult.latencyMs}ms`
        );

        // Double check duplicate prevention: if available AND target is still status = 'checking'
        if (detectionResult.available && target.status === 'checking') {
          console.log(`[MonitorWorker] 🎉 TICKET DETECTED! Updating target status to 'notified' and dispatching alerts...`);
          
          // Section 6.6: Mark as notified immediately in DB so no duplicate alerts can ever fire
          const notifiedAt = new Date().toISOString();
          TargetRepository.updateStatus(target.id, 'notified', notifiedAt);

          // Dispatch voice calls & SMS alerts
          await this.notifierService.notifyAvailability(target);

          // Stop checking this target permanently
          this.activeLoops.delete(targetId);
          break;
        }
      } catch (err: any) {
        console.error(`[MonitorWorker] Transient check error for target ${targetId}:`, err.message);
        CheckRepository.add({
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
      const baseIntervalMs = config.POLL_INTERVAL_SECONDS * 1000;
      const jitterMs = Math.floor(Math.random() * 10000) - 5000; // -5s to +5s jitter
      const sleepTimeMs = Math.max(5000, baseIntervalMs + jitterMs);

      await new Promise((resolve) => setTimeout(resolve, sleepTimeMs));
    }
  }
}
