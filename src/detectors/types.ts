import { DetectionMode, Target } from '../db/schema.js';

export interface DetectionResult {
  available: boolean;
  modeUsed: DetectionMode;
  latencyMs: number;
  details: string;
  error?: string;
  rawPayload?: any;
}

export interface IDetector {
  name: DetectionMode;
  checkAvailability(target: Target): Promise<DetectionResult>;
}
