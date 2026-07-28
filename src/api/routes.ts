import { Router, Request, Response } from 'express';
import { TargetRepository, CheckRepository, NotificationRepository } from '../db/index.js';
import { NotifierService } from '../services/notifier.js';
import { DetectionMode, TargetStatus } from '../db/schema.js';

export const apiRouter = Router();
const notifierService = new NotifierService();

// GET /api/targets - List all targets
apiRouter.get('/targets', (req: Request, res: Response) => {
  const targets = TargetRepository.getAll();
  res.json({ success: true, data: targets });
});

// GET /api/dashboard/summary - Aggregate metrics
apiRouter.get('/dashboard/summary', (req: Request, res: Response) => {
  const stats = CheckRepository.getSummaryStats();
  const targets = TargetRepository.getAll();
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
apiRouter.get('/targets/:id', (req: Request, res: Response) => {
  const target = TargetRepository.getById(req.params.id);
  if (!target) {
    return res.status(404).json({ success: false, error: 'Target not found' });
  }

  const checks = CheckRepository.getRecentForTarget(target.id, 50);
  const notifications = NotificationRepository.getForTarget(target.id);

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
apiRouter.post('/targets', (req: Request, res: Response) => {
  const { movie_name, city, theatre_name, auditorium, show_date, priority, booking_url, phone_number, detection_mode } = req.body;

  if (!movie_name || !theatre_name || !show_date || !booking_url) {
    return res.status(400).json({ success: false, error: 'Missing required target fields' });
  }

  const id = 'target-' + Date.now();
  const newTarget = TargetRepository.create({
    id,
    movie_name,
    city: city || 'Chennai',
    theatre_name,
    auditorium: auditorium || 'PXL',
    show_date,
    priority: priority || 1,
    detection_mode: (detection_mode as DetectionMode) || 'api',
    booking_url,
    phone_number: phone_number || '+919876543210',
    status: 'checking',
  });

  res.status(201).json({ success: true, data: newTarget });
});

// PATCH /api/targets/:id - Update status (pause / resume / reset)
apiRouter.patch('/targets/:id', (req: Request, res: Response) => {
  const target = TargetRepository.getById(req.params.id);
  if (!target) {
    return res.status(404).json({ success: false, error: 'Target not found' });
  }

  const { status, detection_mode } = req.body;

  if (status) {
    const validStatuses: TargetStatus[] = ['checking', 'notified', 'error', 'paused'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, error: 'Invalid status value' });
    }
    TargetRepository.updateStatus(target.id, status, status === 'checking' ? null : target.notified_at);
  }

  if (detection_mode) {
    TargetRepository.setDetectionMode(target.id, detection_mode);
  }

  const updated = TargetRepository.getById(target.id);
  res.json({ success: true, data: updated });
});

// DELETE /api/targets/:id - Remove target
apiRouter.delete('/targets/:id', (req: Request, res: Response) => {
  const target = TargetRepository.getById(req.params.id);
  if (!target) {
    return res.status(404).json({ success: false, error: 'Target not found' });
  }

  TargetRepository.delete(target.id);
  res.json({ success: true, message: 'Target deleted successfully' });
});

// GET /api/targets/:id/checks - Check logs for target
apiRouter.get('/targets/:id/checks', (req: Request, res: Response) => {
  const limit = parseInt((req.query.limit as string) || '50', 10);
  const checks = CheckRepository.getRecentForTarget(req.params.id, limit);
  res.json({ success: true, data: checks });
});

// POST /api/targets/:id/test-notify - Manually trigger test Voice Call & SMS
apiRouter.post('/targets/:id/test-notify', async (req: Request, res: Response) => {
  const target = TargetRepository.getById(req.params.id);
  if (!target) {
    return res.status(404).json({ success: false, error: 'Target not found' });
  }

  try {
    await notifierService.notifyAvailability(target);
    res.json({ success: true, message: `Test notifications triggered for ${target.theatre_name}` });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/targets/:id/simulate-flip - Toggle simulated ticket availability for testing
apiRouter.post('/targets/:id/simulate-flip', (req: Request, res: Response) => {
  const target = TargetRepository.getById(req.params.id);
  if (!target) {
    return res.status(404).json({ success: false, error: 'Target not found' });
  }

  const newSimState = target.simulated_available === 1 ? false : true;
  TargetRepository.setSimulatedAvailability(target.id, newSimState);
  
  // If set to true and was paused/notified, reset status back to checking so worker detects it
  if (newSimState && target.status !== 'checking') {
    TargetRepository.updateStatus(target.id, 'checking', null);
  }

  res.json({
    success: true,
    message: `Simulated availability toggled to ${newSimState ? 'TRUE (Tickets Available!)' : 'FALSE'}.`,
    simulated_available: newSimState,
  });
});
