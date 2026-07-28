"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationRepository = exports.CheckRepository = exports.TargetRepository = exports.db = void 0;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const config_js_1 = require("../config.js");
__exportStar(require("./schema.js"), exports);
if (!fs_1.default.existsSync(config_js_1.config.DATA_DIR)) {
    fs_1.default.mkdirSync(config_js_1.config.DATA_DIR, { recursive: true });
}
const dbPath = path_1.default.join(config_js_1.config.DATA_DIR, 'monitor.db');
exports.db = new better_sqlite3_1.default(dbPath);
// Enable WAL mode for better concurrency performance
exports.db.pragma('journal_mode = WAL');
// Create tables
exports.db.exec(`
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
// Seed default targets from PRD Section 5 if table is empty
const targetCount = exports.db.prepare('SELECT COUNT(*) as count FROM targets').get().count;
if (targetCount === 0) {
    const now = new Date().toISOString();
    const insertStmt = exports.db.prepare(`
    INSERT INTO targets (id, movie_name, city, theatre_name, auditorium, show_date, priority, detection_mode, booking_url, phone_number, status, simulated_available, notified_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
  `);
    // Target 1: PVR VR Chennai, Anna Nagar (PXL)
    insertStmt.run('target-pvr-vr-chennai', 'Spider-Man: Brand New Day', 'Chennai', 'PVR VR Chennai, Anna Nagar', 'PXL', '2026-08-30', 1, 'playwright', 'https://www.pvrcinemas.com/moviesessions/Chennai/SPIDERMAN-BRAND-NEW-DAY/35294', config_js_1.config.NOTIFY_PHONE_NUMBER, 'checking', now);
    // Target 2: INOX Marina Mall, OMR (BIG PIX)
    insertStmt.run('target-inox-marina-mall', 'Spider-Man: Brand New Day', 'Chennai', 'INOX Marina Mall, OMR', 'BIG PIX', '2026-08-30', 2, 'playwright', 'https://in.bookmyshow.com/movies/chennai/spider-man-brand-new-day/buytickets/ET00505581/20260730?etCodes=*&language=english&refEventCode=ET00505581', config_js_1.config.NOTIFY_PHONE_NUMBER, 'checking', now);
    console.log('Seeded initial targets (PVR VR Chennai & INOX Marina Mall).');
}
exports.TargetRepository = {
    getAll() {
        return exports.db.prepare('SELECT * FROM targets ORDER BY priority ASC').all();
    },
    getById(id) {
        return exports.db.prepare('SELECT * FROM targets WHERE id = ?').get(id);
    },
    getActiveTargets() {
        return exports.db.prepare("SELECT * FROM targets WHERE status = 'checking' ORDER BY priority ASC").all();
    },
    create(target) {
        const now = new Date().toISOString();
        exports.db.prepare(`
      INSERT INTO targets (id, movie_name, city, theatre_name, auditorium, show_date, priority, detection_mode, booking_url, phone_number, status, simulated_available, notified_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
    `).run(target.id, target.movie_name, target.city, target.theatre_name, target.auditorium, target.show_date, target.priority, target.detection_mode, target.booking_url, target.phone_number, target.status, now);
        return this.getById(target.id);
    },
    updateStatus(id, status, notified_at = null) {
        if (notified_at) {
            exports.db.prepare('UPDATE targets SET status = ?, notified_at = ? WHERE id = ?').run(status, notified_at, id);
        }
        else {
            exports.db.prepare('UPDATE targets SET status = ? WHERE id = ?').run(status, id);
        }
    },
    setDetectionMode(id, mode) {
        exports.db.prepare('UPDATE targets SET detection_mode = ? WHERE id = ?').run(mode, id);
    },
    setSimulatedAvailability(id, available) {
        exports.db.prepare('UPDATE targets SET simulated_available = ? WHERE id = ?').run(available ? 1 : 0, id);
    },
    delete(id) {
        exports.db.prepare('DELETE FROM targets WHERE id = ?').run(id);
    }
};
exports.CheckRepository = {
    add(check) {
        const id = 'chk-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
        exports.db.prepare(`
      INSERT INTO checks (id, target_id, checked_at, available, mode_used, latency_ms, details, error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, check.target_id, check.checked_at, check.available, check.mode_used, check.latency_ms, check.details, check.error || null);
    },
    getRecentForTarget(target_id, limit = 50) {
        return exports.db.prepare('SELECT * FROM checks WHERE target_id = ? ORDER BY checked_at DESC LIMIT ?').all(target_id, limit);
    },
    getSummaryStats() {
        const today = new Date().toISOString().split('T')[0];
        const totalToday = exports.db.prepare("SELECT COUNT(*) as count FROM checks WHERE checked_at LIKE ?").get(`${today}%`).count;
        const lastCheck = exports.db.prepare('SELECT checked_at FROM checks ORDER BY checked_at DESC LIMIT 1').get();
        return {
            checks_today: totalToday,
            last_checked_at: lastCheck?.checked_at || null,
            monitoring_since: exports.db.prepare('SELECT MIN(created_at) as min_date FROM targets').get().min_date || new Date().toISOString()
        };
    }
};
exports.NotificationRepository = {
    add(notification) {
        const id = 'notif-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
        exports.db.prepare(`
      INSERT INTO notifications (id, target_id, channel, attempt_number, status, sent_at, details)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, notification.target_id, notification.channel, notification.attempt_number, notification.status, notification.sent_at, notification.details || null);
    },
    getForTarget(target_id) {
        return exports.db.prepare('SELECT * FROM notifications WHERE target_id = ? ORDER BY sent_at DESC').all(target_id);
    }
};
