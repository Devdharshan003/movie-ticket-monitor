export type TargetStatus = 'checking' | 'notified' | 'error' | 'paused';
export type DetectionMode = 'api' | 'playwright' | 'scraping';
export type NotificationChannel = 'call' | 'sms' | 'email';
export type NotificationStatus = 'sent' | 'delivered' | 'failed' | 'no_answer';

export interface Target {
  id: string;
  movie_name: string;
  city: string;
  theatre_name: string;
  auditorium: string;
  show_date: string;
  priority: number;
  detection_mode: DetectionMode;
  booking_url: string;
  phone_number: string;
  status: TargetStatus;
  simulated_available: number; // 0 or 1
  notified_at: string | null;
  created_at: string;
}

export interface CheckLog {
  id: string;
  target_id: string;
  checked_at: string;
  available: number; // 0 or 1
  mode_used: DetectionMode;
  latency_ms: number;
  details: string;
  error: string | null;
}

export interface NotificationLog {
  id: string;
  target_id: string;
  channel: NotificationChannel;
  attempt_number: number;
  status: NotificationStatus;
  sent_at: string;
  details?: string;
}
