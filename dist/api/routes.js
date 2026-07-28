"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.apiRouter = void 0;
const express_1 = require("express");
const index_js_1 = require("../db/index.js");
const notifier_js_1 = require("../services/notifier.js");
exports.apiRouter = (0, express_1.Router)();
const notifierService = new notifier_js_1.NotifierService();
// GET /api/targets - List all targets
exports.apiRouter.get('/targets', (req, res) => {
    const targets = index_js_1.TargetRepository.getAll();
    res.json({ success: true, data: targets });
});
// GET /api/dashboard/summary - Aggregate metrics
exports.apiRouter.get('/dashboard/summary', (req, res) => {
    const stats = index_js_1.CheckRepository.getSummaryStats();
    const targets = index_js_1.TargetRepository.getAll();
    const activeTargetsCount = targets.filter(t => t.status === 'checking').length;
    res.json({
        success: true,
        data: {
            ...stats,
            total_targets: targets.length,
            active_targets: activeTargetsCount,
            targets_summary: targets.map(t => ({
                id: t.id,
                movie_name: t.movie_name,
                theatre_name: t.theatre_name,
                auditorium: t.auditorium,
                status: t.status,
                detection_mode: t.detection_mode,
                notified_at: t.notified_at,
            })),
        },
    });
});
// GET /api/targets/:id - Detail & recent check history
exports.apiRouter.get('/targets/:id', (req, res) => {
    const target = index_js_1.TargetRepository.getById(req.params.id);
    if (!target) {
        return res.status(404).json({ success: false, error: 'Target not found' });
    }
    const checks = index_js_1.CheckRepository.getRecentForTarget(target.id, 50);
    const notifications = index_js_1.NotificationRepository.getForTarget(target.id);
    res.json({
        success: true,
        data: {
            target,
            checks,
            notifications,
        },
    });
});
// POST /api/targets - Add new target
exports.apiRouter.post('/targets', (req, res) => {
    const { movie_name, city, theatre_name, auditorium, show_date, priority, booking_url, phone_number, detection_mode } = req.body;
    if (!movie_name || !theatre_name || !show_date || !booking_url) {
        return res.status(400).json({ success: false, error: 'Missing required target fields' });
    }
    const id = 'target-' + Date.now();
    const newTarget = index_js_1.TargetRepository.create({
        id,
        movie_name,
        city: city || 'Chennai',
        theatre_name,
        auditorium: auditorium || 'PXL',
        show_date,
        priority: priority || 1,
        detection_mode: detection_mode || 'api',
        booking_url,
        phone_number: phone_number || '+919876543210',
        status: 'checking',
    });
    res.status(201).json({ success: true, data: newTarget });
});
// PATCH /api/targets/:id - Update status (pause / resume / reset)
exports.apiRouter.patch('/targets/:id', (req, res) => {
    const target = index_js_1.TargetRepository.getById(req.params.id);
    if (!target) {
        return res.status(404).json({ success: false, error: 'Target not found' });
    }
    const { status, detection_mode } = req.body;
    if (status) {
        const validStatuses = ['checking', 'notified', 'error', 'paused'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, error: 'Invalid status value' });
        }
        index_js_1.TargetRepository.updateStatus(target.id, status, status === 'checking' ? null : target.notified_at);
    }
    if (detection_mode) {
        index_js_1.TargetRepository.setDetectionMode(target.id, detection_mode);
    }
    const updated = index_js_1.TargetRepository.getById(target.id);
    res.json({ success: true, data: updated });
});
// DELETE /api/targets/:id - Remove target
exports.apiRouter.delete('/targets/:id', (req, res) => {
    const target = index_js_1.TargetRepository.getById(req.params.id);
    if (!target) {
        return res.status(404).json({ success: false, error: 'Target not found' });
    }
    index_js_1.TargetRepository.delete(target.id);
    res.json({ success: true, message: 'Target deleted successfully' });
});
// GET /api/targets/:id/checks - Check logs for target
exports.apiRouter.get('/targets/:id/checks', (req, res) => {
    const limit = parseInt(req.query.limit || '50', 10);
    const checks = index_js_1.CheckRepository.getRecentForTarget(req.params.id, limit);
    res.json({ success: true, data: checks });
});
// POST /api/targets/:id/test-notify - Manually trigger test Voice Call & SMS
exports.apiRouter.post('/targets/:id/test-notify', async (req, res) => {
    const target = index_js_1.TargetRepository.getById(req.params.id);
    if (!target) {
        return res.status(404).json({ success: false, error: 'Target not found' });
    }
    try {
        await notifierService.notifyAvailability(target);
        res.json({ success: true, message: `Test notifications triggered for ${target.theatre_name}` });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});
// POST /api/targets/:id/simulate-flip - Toggle simulated ticket availability for testing
exports.apiRouter.post('/targets/:id/simulate-flip', (req, res) => {
    const target = index_js_1.TargetRepository.getById(req.params.id);
    if (!target) {
        return res.status(404).json({ success: false, error: 'Target not found' });
    }
    const newSimState = target.simulated_available === 1 ? false : true;
    index_js_1.TargetRepository.setSimulatedAvailability(target.id, newSimState);
    // If set to true and was paused/notified, reset status back to checking so worker detects it
    if (newSimState && target.status !== 'checking') {
        index_js_1.TargetRepository.updateStatus(target.id, 'checking', null);
    }
    res.json({
        success: true,
        message: `Simulated availability toggled to ${newSimState ? 'TRUE (Tickets Available!)' : 'FALSE'}.`,
        simulated_available: newSimState,
    });
});
