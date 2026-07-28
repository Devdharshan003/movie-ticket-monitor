import { describe, it, expect, beforeEach } from 'vitest';
import { TargetRepository, CheckRepository, db } from './db/index.js';
import { ApiDetector } from './detectors/apiDetector.js';

describe('Movie Ticket Availability Monitor', () => {
  beforeEach(() => {
    // Clear check logs before each test
    db.prepare('DELETE FROM checks').run();
  });

  it('should seed default targets correctly', () => {
    const targets = TargetRepository.getAll();
    expect(targets.length).toBeGreaterThanOrEqual(2);
    
    const pvr = targets.find(t => t.id === 'target-pvr-vr-chennai');
    expect(pvr).toBeDefined();
    expect(pvr?.movie_name).toBe('Spider-Man: Brand New Day');
    expect(pvr?.theatre_name).toContain('PVR VR Chennai');
    expect(pvr?.status).toBe('checking');
  });

  it('should detect simulated availability flip', async () => {
    const pvr = TargetRepository.getById('target-pvr-vr-chennai')!;
    
    const detector = new ApiDetector();
    let result = await detector.checkAvailability(pvr);
    expect(result.available).toBe(false);

    // Toggle simulation flag
    TargetRepository.setSimulatedAvailability(pvr.id, true);
    const updatedTarget = TargetRepository.getById(pvr.id)!;
    
    result = await detector.checkAvailability(updatedTarget);
    expect(result.available).toBe(true);

    // Reset simulation flag
    TargetRepository.setSimulatedAvailability(pvr.id, false);
  });

  it('should prevent re-checking notified targets (duplicate prevention)', () => {
    const targetId = 'target-pvr-vr-chennai';
    
    // Mark target as notified
    TargetRepository.updateStatus(targetId, 'notified', new Date().toISOString());

    // Active targets query must exclude notified target
    const activeTargets = TargetRepository.getActiveTargets();
    const isPresent = activeTargets.some(t => t.id === targetId);

    expect(isPresent).toBe(false);

    // Restore checking status for system default
    TargetRepository.updateStatus(targetId, 'checking', null);
  });
});
