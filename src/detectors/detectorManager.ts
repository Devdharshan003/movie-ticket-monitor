import { Target, TargetRepository } from '../db/index.js';
import { ApiDetector } from './apiDetector.js';
import { PlaywrightDetector } from './playwrightDetector.js';
import { DetectionResult, IDetector } from './types.js';

export class DetectorManager {
  private apiDetector = new ApiDetector();
  private playwrightDetector = new PlaywrightDetector();

  async executeCheck(target: Target): Promise<DetectionResult> {
    // 1. Try preferred mode recorded on target (or API first)
    let primaryDetector: IDetector = target.detection_mode === 'playwright' 
      ? this.playwrightDetector 
      : this.apiDetector;

    let fallbackDetector: IDetector = primaryDetector === this.apiDetector 
      ? this.playwrightDetector 
      : this.apiDetector;

    let result = await primaryDetector.checkAvailability(target);

    // If primary failed due to network/parsing error, execute fallback tier
    if (result.error && !result.available) {
      console.log(`[DetectorManager] Primary detector '${primaryDetector.name}' failed for target ${target.id}: ${result.error}. Trying fallback '${fallbackDetector.name}'...`);
      
      const fallbackResult = await fallbackDetector.checkAvailability(target);
      
      if (!fallbackResult.error) {
        // Fallback succeeded! Update detection mode in DB so dashboard surfaces active mode
        TargetRepository.setDetectionMode(target.id, fallbackDetector.name);
        return fallbackResult;
      }
    }

    // Update active detection mode on target record if changed
    if (target.detection_mode !== result.modeUsed) {
      TargetRepository.setDetectionMode(target.id, result.modeUsed);
    }

    return result;
  }
}
