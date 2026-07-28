import { Target, TargetRepository } from '../db/index.js';
import { ApiDetector } from './apiDetector.js';
import { PlaywrightDetector } from './playwrightDetector.js';
import { DetectionResult, IDetector } from './types.js';

export class DetectorManager {
  private apiDetector = new ApiDetector();
  private playwrightDetector = new PlaywrightDetector();

  async executeCheck(target: Target): Promise<DetectionResult> {
    // Primary mode is playwright, fallback is fast API check
    let primaryDetector: IDetector = target.detection_mode === 'api'
      ? this.apiDetector
      : this.playwrightDetector;

    let fallbackDetector: IDetector = primaryDetector === this.apiDetector
      ? this.playwrightDetector
      : this.apiDetector;

    let result = await primaryDetector.checkAvailability(target);

    // If primary encountered a transient cloud timeout, try fallback mode
    if (result.error && !result.available) {
      const fallbackResult = await fallbackDetector.checkAvailability(target);
      if (!fallbackResult.error) {
        TargetRepository.setDetectionMode(target.id, fallbackDetector.name);
        return fallbackResult;
      }
    }

    if (target.detection_mode !== result.modeUsed) {
      TargetRepository.setDetectionMode(target.id, result.modeUsed);
    }

    return result;
  }
}
