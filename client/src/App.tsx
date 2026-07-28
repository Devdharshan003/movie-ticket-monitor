import React, { useState, useEffect } from 'react';
import {
  Film,
  PhoneCall,
  MessageSquare,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Play,
  Pause,
  RefreshCw,
  ExternalLink,
  Clock,
  ShieldCheck,
  Zap,
  Server,
  Terminal,
  Volume2
} from 'lucide-react';

interface Target {
  id: string;
  movie_name: string;
  city: string;
  theatre_name: string;
  auditorium: string;
  show_date: string;
  priority: number;
  detection_mode: 'api' | 'playwright' | 'scraping';
  booking_url: string;
  phone_number: string;
  status: 'checking' | 'notified' | 'error' | 'paused';
  simulated_available: number;
  notified_at: string | null;
  created_at: string;
}

interface CheckLog {
  id: string;
  target_id: string;
  checked_at: string;
  available: number;
  mode_used: string;
  latency_ms: number;
  details: string;
  error: string | null;
}

interface SummaryData {
  checks_today: number;
  last_checked_at: string | null;
  monitoring_since: string;
  total_targets: number;
  active_targets: number;
}

export default function App() {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [checkLogs, setCheckLogs] = useState<CheckLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Fetch summary and targets
  const fetchData = async () => {
    try {
      const [sumRes, tarRes] = await Promise.all([
        fetch('/api/dashboard/summary'),
        fetch('/api/targets')
      ]);

      const sumJson = await sumRes.json();
      const tarJson = await tarRes.json();

      if (sumJson.success) setSummary(sumJson.data);
      if (tarJson.success) {
        setTargets(tarJson.data);
        if (!selectedTargetId && tarJson.data.length > 0) {
          setSelectedTargetId(tarJson.data[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch check logs for selected target
  const fetchCheckLogs = async (targetId: string) => {
    try {
      const res = await fetch(`/api/targets/${targetId}/checks?limit=30`);
      const json = await res.json();
      if (json.success) {
        setCheckLogs(json.data);
      }
    } catch (err) {
      console.error('Failed to fetch check logs:', err);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 4000); // 4-second dashboard poll
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (selectedTargetId) {
      fetchCheckLogs(selectedTargetId);
      const interval = setInterval(() => fetchCheckLogs(selectedTargetId), 4000);
      return () => clearInterval(interval);
    }
  }, [selectedTargetId]);

  const showNotification = (msg: string) => {
    setActionMessage(msg);
    setTimeout(() => setActionMessage(null), 4000);
  };

  // Action Handlers
  const handleTestNotify = async (targetId: string) => {
    try {
      const res = await fetch(`/api/targets/${targetId}/test-notify`, { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        showNotification(`📞 Voice Call & SMS test triggered successfully!`);
      } else {
        showNotification(`❌ Test trigger error: ${json.error}`);
      }
    } catch (err: any) {
      showNotification(`❌ Error triggering test notification`);
    }
  };

  const handleSimulateFlip = async (targetId: string) => {
    try {
      const res = await fetch(`/api/targets/${targetId}/simulate-flip`, { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        showNotification(json.message);
        fetchData();
      }
    } catch (err) {
      showNotification(`❌ Error toggling simulation flag`);
    }
  };

  const handleToggleStatus = async (target: Target) => {
    const newStatus = target.status === 'checking' ? 'paused' : 'checking';
    try {
      const res = await fetch(`/api/targets/${target.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();
      if (json.success) {
        showNotification(`Target ${newStatus === 'checking' ? 'resumed' : 'paused'}`);
        fetchData();
      }
    } catch (err) {
      showNotification(`❌ Error updating target status`);
    }
  };

  return (
    <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '24px 16px' }}>
      
      {/* Action Notification Toast */}
      {actionMessage && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          zIndex: 9999,
          padding: '12px 20px',
          background: 'rgba(28, 37, 57, 0.95)',
          border: '1px solid rgba(225, 29, 72, 0.4)',
          borderRadius: '12px',
          color: '#fff',
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontWeight: 600
        }}>
          <Zap size={18} color="#e11d48" />
          {actionMessage}
        </div>
      )}

      {/* Header Banner */}
      <header style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
        marginBottom: '28px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #e11d48 0%, #be123c 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 20px rgba(225, 29, 72, 0.4)'
          }}>
            <Film size={26} color="#fff" />
          </div>
          <div>
            <h1 style={{ fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '10px' }}>
              Ticket Sentinel
              <span className="badge badge-checking" style={{ fontSize: '0.7rem' }}>
                <span className="live-pulse"></span> LIVE MONITORING
              </span>
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '2px' }}>
              Real-time Availability Watchdog & Automated Voice Call Alert System
            </p>
          </div>
        </div>

        <button className="btn btn-secondary" onClick={fetchData}>
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
          Refresh Stats
        </button>
      </header>

      {/* Metrics Row */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '16px',
        marginBottom: '28px'
      }}>
        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '8px' }}>
            <span>Total Checks Today</span>
            <Activity size={18} color="var(--accent-cyan)" />
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-main)' }}>
            {summary ? summary.checks_today.toLocaleString() : '...'}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '4px' }}>
            Polling interval: ~30s (with jitter)
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '8px' }}>
            <span>Last Checked Time</span>
            <Clock size={18} color="var(--accent-emerald)" />
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-main)', marginTop: '4px' }}>
            {summary?.last_checked_at
              ? new Date(summary.last_checked_at).toLocaleTimeString()
              : 'Checking now...'}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '4px' }}>
            {summary?.last_checked_at ? new Date(summary.last_checked_at).toLocaleDateString() : 'Active worker'}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '8px' }}>
            <span>Active Target Loops</span>
            <Server size={18} color="var(--primary)" />
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--primary)' }}>
            {summary ? `${summary.active_targets} / ${summary.total_targets}` : '...'}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '4px' }}>
            Independent concurrent loops
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '8px' }}>
            <span>Alert Destination</span>
            <PhoneCall size={18} color="var(--accent-amber)" />
          </div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)', marginTop: '4px' }}>
            Phone + SMS
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '4px' }}>
            Voice call retries: 3 attempts
          </div>
        </div>
      </div>

      {/* Main Grid: Targets + Live Logs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: '24px' }}>
        
        {/* Left Column: Target Cards */}
        <div>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={20} color="var(--primary)" />
            Monitored Theatre Targets
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {targets.map((target) => (
              <div
                key={target.id}
                className="glass-panel"
                style={{
                  padding: '20px',
                  borderColor: selectedTargetId === target.id ? 'rgba(225, 29, 72, 0.4)' : undefined,
                  boxShadow: selectedTargetId === target.id ? '0 0 20px rgba(225, 29, 72, 0.15)' : undefined
                }}
                onClick={() => setSelectedTargetId(target.id)}
              >
                {/* Header info */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span className="badge badge-mode" style={{ background: 'rgba(225, 29, 72, 0.15)', color: '#f43f5e' }}>
                        P{target.priority}
                      </span>
                      <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{target.theatre_name}</h3>
                    </div>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                      {target.movie_name} • {target.auditorium} Auditorium • {target.show_date}
                    </p>
                  </div>

                  {/* Status Badge */}
                  <div>
                    {target.status === 'checking' && (
                      <span className="badge badge-checking">
                        <span className="live-pulse"></span> CHECKING
                      </span>
                    )}
                    {target.status === 'notified' && (
                      <span className="badge badge-notified">
                        <CheckCircle2 size={13} /> NOTIFIED & STOPPED
                      </span>
                    )}
                    {target.status === 'paused' && (
                      <span className="badge badge-paused">
                        <Pause size={13} /> PAUSED
                      </span>
                    )}
                    {target.status === 'error' && (
                      <span className="badge badge-error">
                        <AlertTriangle size={13} /> ERROR
                      </span>
                    )}
                  </div>
                </div>

                {/* Target Metadata Bar */}
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '10px 14px',
                  background: 'rgba(0, 0, 0, 0.25)',
                  borderRadius: '10px',
                  marginBottom: '16px',
                  fontSize: '0.8rem',
                  color: 'var(--text-muted)'
                }}>
                  <span>Detection Mode: <strong className="badge badge-mode" style={{ marginLeft: '4px' }}>{target.detection_mode.toUpperCase()}</strong></span>
                  <span>•</span>
                  <span>Alert Phone: <strong style={{ color: 'var(--text-main)' }}>{target.phone_number}</strong></span>
                  {target.notified_at && (
                    <>
                      <span>•</span>
                      <span style={{ color: '#38bdf8' }}>Notified At: {new Date(target.notified_at).toLocaleTimeString()}</span>
                    </>
                  )}
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                  <button
                    className="btn btn-primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTestNotify(target.id);
                    }}
                    style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                  >
                    <PhoneCall size={14} />
                    Test Voice Call & SMS
                  </button>

                  <button
                    className="btn btn-secondary"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSimulateFlip(target.id);
                    }}
                    style={{
                      fontSize: '0.8rem',
                      padding: '6px 12px',
                      background: target.simulated_available === 1 ? 'rgba(16, 185, 129, 0.2)' : undefined,
                      borderColor: target.simulated_available === 1 ? 'rgba(16, 185, 129, 0.4)' : undefined,
                      color: target.simulated_available === 1 ? '#34d399' : undefined
                    }}
                  >
                    <Zap size={14} />
                    {target.simulated_available === 1 ? 'Simulated Open (ACTIVE)' : 'Simulate Tickets Open'}
                  </button>

                  <button
                    className="btn btn-secondary"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleStatus(target);
                    }}
                    style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                  >
                    {target.status === 'checking' ? <Pause size={14} /> : <Play size={14} />}
                    {target.status === 'checking' ? 'Pause' : 'Resume'}
                  </button>

                  <a
                    href={target.booking_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                    onClick={(e) => e.stopPropagation()}
                    style={{ fontSize: '0.8rem', padding: '6px 12px', marginLeft: 'auto' }}
                  >
                    <ExternalLink size={14} />
                    Booking Site
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Live Check Stream Logs */}
        <div>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Terminal size={20} color="var(--accent-cyan)" />
            Real-Time Poll Checks Stream
          </h2>

          <div className="glass-panel" style={{ padding: '16px', minHeight: '480px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '12px', display: 'flex', justifyContent: 'space-between' }}>
              <span>Showing last {checkLogs.length} poll cycles</span>
              <span style={{ fontFamily: 'var(--font-mono)' }}>Target: {selectedTargetId}</span>
            </div>

            <div style={{
              flex: 1,
              maxHeight: '460px',
              overflowY: 'auto',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.78rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}>
              {checkLogs.length === 0 ? (
                <div style={{ padding: '40px 0', textTransform: 'uppercase', color: 'var(--text-dim)', textAlign: 'center' }}>
                  No check logs recorded yet...
                </div>
              ) : (
                checkLogs.map((log) => (
                  <div
                    key={log.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: log.available ? 'rgba(16, 185, 129, 0.12)' : 'rgba(0, 0, 0, 0.3)',
                      border: log.available ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(255, 255, 255, 0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-dim)' }}>
                        {new Date(log.checked_at).toLocaleTimeString()}
                      </span>
                      <span style={{ color: log.available ? '#34d399' : '#f43f5e', fontWeight: 600 }}>
                        {log.available ? '✅ SEATS AVAILABLE' : '❌ NOT BOOKABLE'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                      <span>Mode: {log.mode_used.toUpperCase()}</span>
                      <span>Latency: {log.latency_ms}ms</span>
                    </div>

                    <div style={{ color: 'var(--text-main)', opacity: 0.9, marginTop: '2px' }}>
                      {log.details}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
