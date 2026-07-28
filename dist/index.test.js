"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const index_js_1 = require("./db/index.js");
const apiDetector_js_1 = require("./detectors/apiDetector.js");
(0, vitest_1.describe)('Movie Ticket Availability Monitor', () => {
    (0, vitest_1.beforeEach)(() => {
        // Clear check logs before each test
        index_js_1.db.prepare('DELETE FROM checks').run();
    });
    (0, vitest_1.it)('should seed default targets correctly', () => {
        const targets = index_js_1.TargetRepository.getAll();
        (0, vitest_1.expect)(targets.length).toBeGreaterThanOrEqual(2);
        const pvr = targets.find(t => t.id === 'target-pvr-vr-chennai');
        (0, vitest_1.expect)(pvr).toBeDefined();
        (0, vitest_1.expect)(pvr?.movie_name).toBe('Spider-Man: Brand New Day');
        (0, vitest_1.expect)(pvr?.theatre_name).toContain('PVR VR Chennai');
        (0, vitest_1.expect)(pvr?.status).toBe('checking');
    });
    (0, vitest_1.it)('should detect simulated availability flip', async () => {
        const pvr = index_js_1.TargetRepository.getById('target-pvr-vr-chennai');
        const detector = new apiDetector_js_1.ApiDetector();
        let result = await detector.checkAvailability(pvr);
        (0, vitest_1.expect)(result.available).toBe(false);
        // Toggle simulation flag
        index_js_1.TargetRepository.setSimulatedAvailability(pvr.id, true);
        const updatedTarget = index_js_1.TargetRepository.getById(pvr.id);
        result = await detector.checkAvailability(updatedTarget);
        (0, vitest_1.expect)(result.available).toBe(true);
        // Reset simulation flag
        index_js_1.TargetRepository.setSimulatedAvailability(pvr.id, false);
    });
    (0, vitest_1.it)('should prevent re-checking notified targets (duplicate prevention)', () => {
        const targetId = 'target-pvr-vr-chennai';
        // Mark target as notified
        index_js_1.TargetRepository.updateStatus(targetId, 'notified', new Date().toISOString());
        // Active targets query must exclude notified target
        const activeTargets = index_js_1.TargetRepository.getActiveTargets();
        const isPresent = activeTargets.some(t => t.id === targetId);
        (0, vitest_1.expect)(isPresent).toBe(false);
        // Restore checking status for system default
        index_js_1.TargetRepository.updateStatus(targetId, 'checking', null);
    });
});
