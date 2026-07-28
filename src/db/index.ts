import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { config } from '../config.js';
import { Target, CheckLog, NotificationLog } from './schema.js';
export * from './schema.js';

if (!fs.existsSync(config.DATA_DIR)) {
  fs.mkdirSync(config.DATA_DIR, { recursive: true });
}

const dbPath = path.join(config.DATA_DIR, 'monitor.db');
export const db = new Database(dbPath);

// Enable WAL mode for better concurrency performance
db.pragma('journal_mode = WAL');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS targets (
    id TEXT PRIMARY KEY,
    movie_name TEXT NOT NULL,
    city TEXT NOT NULL,
    theatre_name TEXT NOT NULL,
    auditorium TEXT NOT NULL,
    show_date TEXT NOT NULL,
    priority INTEGER NOT NULL,
    detection_mode TEXT NOT NULL,
    booking_url TEXT NOT NULL,
    phone_number TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'checking',
    simulated_available INTEGER NOT NULL DEFAULT 0,
    notified_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS checks (
    id TEXT PRIMARY KEY,
    target_id TEXT NOT NULL,
    checked_at TEXT NOT NULL,
    available INTEGER NOT NULL,
    mode_used TEXT NOT NULL,
    latency_ms INTEGER NOT NULL,
    details TEXT NOT NULL,
    error TEXT,
    FOREIGN KEY (target_id) REFERENCES targets (id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    target_id TEXT NOT NULL,
    channel TEXT NOT NULL,
    attempt_number INTEGER NOT NULL,
    status TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    details TEXT,
    FOREIGN KEY (target_id) REFERENCES targets (id) ON DELETE CASCADE
  );
`);

const now = new Date().toISOString();

const defaultTargets = [
  // 30 July 2026 Targets
  {
    id: 'target-pvr-vr-chennai-jul30',
    movie_name: 'Spider-Man: Brand New Day',
    city: 'Chennai',
    theatre_name: 'PVR VR Chennai Anna Nagar',
    auditorium: 'PXL',
    show_date: '2026-07-30',
    priority: 1,
    detection_mode: 'playwright',
    booking_url: 'https://www.pvrcinemas.com/moviesessions/Chennai/SPIDERMAN-BRAND-NEW-DAY/35294',
    phone_number: config.NOTIFY_PHONE_NUMBER,
  },
  {
    id: 'target-inox-marina-mall-jul30',
    movie_name: 'Spider-Man: Brand New Day',
    city: 'Chennai',
    theatre_name: 'INOX The Marina Mall, OMR, Chennai',
    auditorium: 'BIG PIX',
    show_date: '2026-07-30',
    priority: 2,
    detection_mode: 'playwright',
    booking_url: 'https://in.bookmyshow.com/movies/chennai/spider-man-brand-new-day/buytickets/ET00505581/20260730?etCodes=*&language=english&refEventCode=ET00505581',
    phone_number: config.NOTIFY_PHONE_NUMBER,
  },
  // 31 July 2026 Targets
  {
    id: 'target-pvr-vr-chennai-jul31',
    movie_name: 'Spider-Man: Brand New Day',
    city: 'Chennai',
    theatre_name: 'PVR VR Chennai Anna Nagar',
    auditorium: 'PXL',
    show_date: '2026-07-31',
    priority: 1,
    detection_mode: 'playwright',
    booking_url: 'https://www.pvrcinemas.com/moviesessions/Chennai/SPIDERMAN-BRAND-NEW-DAY/35294',
    phone_number: config.NOTIFY_PHONE_NUMBER,
  },
  {
    id: 'target-inox-marina-mall-jul31',
    movie_name: 'Spider-Man: Brand New Day',
    city: 'Chennai',
    theatre_name: 'INOX The Marina Mall, OMR, Chennai',
    auditorium: 'BIG PIX',
    show_date: '2026-07-31',
    priority: 2,
    detection_mode: 'playwright',
    booking_url: 'https://in.bookmyshow.com/movies/chennai/spider-man-brand-new-day/buytickets/ET00505581/20260731?etCodes=*&language=english&refEventCode=ET00505581',
    phone_number: config.NOTIFY_PHONE_NUMBER,
  },
  // 1 August 2026 Targets
  {
    id: 'target-pvr-vr-chennai-aug01',
    movie_name: 'Spider-Man: Brand New Day',
    city: 'Chennai',
    theatre_name: 'PVR VR Chennai Anna Nagar',
    auditorium: 'PXL',
    show_date: '2026-08-01',
    priority: 1,
    detection_mode: 'playwright',
    booking_url: 'https://www.pvrcinemas.com/moviesessions/Chennai/SPIDERMAN-BRAND-NEW-DAY/35294',
    phone_number: config.NOTIFY_PHONE_NUMBER,
  },
  {
    id: 'target-inox-marina-mall-aug01',
    movie_name: 'Spider-Man: Brand New Day',
    city: 'Chennai',
    theatre_name: 'INOX The Marina Mall, OMR, Chennai',
    auditorium: 'BIG PIX',
    show_date: '2026-08-01',
    priority: 2,
    detection_mode: 'playwright',
    booking_url: 'https://in.bookmyshow.com/movies/chennai/spider-man-brand-new-day/buytickets/ET00505581/20260801?etCodes=*&language=english&refEventCode=ET00505581',
    phone_number: config.NOTIFY_PHONE_NUMBER,
  },
];

const insertOrReplaceStmt = db.prepare(`
  INSERT INTO targets (id, movie_name, city, theatre_name, auditorium, show_date, priority, detection_mode, booking_url, phone_number, status, simulated_available, notified_at, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'checking', 0, NULL, ?)
  ON CONFLICT(id) DO UPDATE SET
    theatre_name=excluded.theatre_name,
    show_date=excluded.show_date,
    booking_url=excluded.booking_url,
    phone_number=excluded.phone_number,
    status='checking',
    simulated_available=0
`);

for (const t of defaultTargets) {
  insertOrReplaceStmt.run(
    t.id,
    t.movie_name,
    t.city,
    t.theatre_name,
    t.auditorium,
    t.show_date,
    t.priority,
    t.detection_mode,
    t.booking_url,
    t.phone_number,
    now
  );
}

// Reset simulated availability flag and restore status to checking on startup when SIMULATION_MODE is false
if (!config.SIMULATION_MODE) {
  db.prepare("UPDATE targets SET simulated_available = 0, status = 'checking', notified_at = NULL").run();
  console.log('[DB] Reset targets to production checking mode.');
}

export const TargetRepository = {
  getAll(): Target[] {
    return db.prepare('SELECT * FROM targets ORDER BY priority ASC').all() as Target[];
  },
  
  getById(id: string): Target | undefined {
    return db.prepare('SELECT * FROM targets WHERE id = ?').get(id) as Target | undefined;
  },

  getActiveTargets(): Target[] {
    return db.prepare("SELECT * FROM targets WHERE status = 'checking' ORDER BY priority ASC").all() as Target[];
  },

  create(target: Omit<Target, 'created_at' | 'notified_at' | 'simulated_available'>): Target {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO targets (id, movie_name, city, theatre_name, auditorium, show_date, priority, detection_mode, booking_url, phone_number, status, simulated_available, notified_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
    `).run(
      target.id,
      target.movie_name,
      target.city,
      target.theatre_name,
      target.auditorium,
      target.show_date,
      target.priority,
      target.detection_mode,
      target.booking_url,
      target.phone_number,
      target.status,
      now
    );
    return this.getById(target.id)!;
  },

  updateStatus(id: string, status: Target['status'], notified_at: string | null = null): void {
    if (notified_at) {
      db.prepare('UPDATE targets SET status = ?, notified_at = ? WHERE id = ?').run(status, notified_at, id);
    } else {
      db.prepare('UPDATE targets SET status = ? WHERE id = ?').run(status, id);
    }
  },

  setDetectionMode(id: string, mode: Target['detection_mode']): void {
    db.prepare('UPDATE targets SET detection_mode = ? WHERE id = ?').run(mode, id);
  },

  setSimulatedAvailability(id: string, available: boolean): void {
    db.prepare('UPDATE targets SET simulated_available = ? WHERE id = ?').run(available ? 1 : 0, id);
  },

  delete(id: string): void {
    db.prepare('DELETE FROM targets WHERE id = ?').run(id);
  }
};

export const CheckRepository = {
  add(check: Omit<CheckLog, 'id'>): void {
    const id = 'chk-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
    db.prepare(`
      INSERT INTO checks (id, target_id, checked_at, available, mode_used, latency_ms, details, error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      check.target_id,
      check.checked_at,
      check.available,
      check.mode_used,
      check.latency_ms,
      check.details,
      check.error || null
    );
  },

  getRecentForTarget(target_id: string, limit = 50): CheckLog[] {
    return db.prepare('SELECT * FROM checks WHERE target_id = ? ORDER BY checked_at DESC LIMIT ?').all(target_id, limit) as CheckLog[];
  },

  getSummaryStats() {
    const today = new Date().toISOString().split('T')[0];
    const totalToday = (db.prepare("SELECT COUNT(*) as count FROM checks WHERE checked_at LIKE ?").get(`${today}%`) as { count: number }).count;
    const lastCheck = db.prepare('SELECT checked_at FROM checks ORDER BY checked_at DESC LIMIT 1').get() as { checked_at: string } | undefined;
    
    return {
      checks_today: totalToday,
      last_checked_at: lastCheck?.checked_at || null,
      monitoring_since: (db.prepare('SELECT MIN(created_at) as min_date FROM targets').get() as { min_date: string }).min_date || new Date().toISOString()
    };
  }
};

export const NotificationRepository = {
  add(notification: Omit<NotificationLog, 'id'>): void {
    const id = 'notif-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
    db.prepare(`
      INSERT INTO notifications (id, target_id, channel, attempt_number, status, sent_at, details)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      notification.target_id,
      notification.channel,
      notification.attempt_number,
      notification.status,
      notification.sent_at,
      notification.details || null
    );
  },

  getForTarget(target_id: string): NotificationLog[] {
    return db.prepare('SELECT * FROM notifications WHERE target_id = ? ORDER BY sent_at DESC').all(target_id) as NotificationLog[];
  }
};
