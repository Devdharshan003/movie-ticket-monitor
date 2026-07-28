import { config } from './config.js';
import { createServer } from './api/server.js';
import { MonitorWorker } from './services/monitorWorker.js';

async function bootstrap() {
  const maskedSid = config.TWILIO_ACCOUNT_SID && config.TWILIO_ACCOUNT_SID.length > 8 
    ? `${config.TWILIO_ACCOUNT_SID.substring(0, 6)}...${config.TWILIO_ACCOUNT_SID.substring(config.TWILIO_ACCOUNT_SID.length - 4)}` 
    : config.TWILIO_ACCOUNT_SID;

  console.log(`\n============================================================`);
  console.log(`🎬 Movie Ticket Availability Monitor & Voice Alert Bot v1.0`);
  console.log(`============================================================`);
  console.log(`Target Movie : Spider-Man: Brand New Day`);
  console.log(`Show Date    : 30 August 2026`);
  console.log(`Poll SLA     : ${config.POLL_INTERVAL_SECONDS}s (with randomized jitter)`);
  console.log(`Twilio SID   : ${maskedSid}`);
  console.log(`Target Phone : ${config.NOTIFY_PHONE_NUMBER}`);
  console.log(`Mode         : ${config.SIMULATION_MODE ? '🧪 SIMULATION (Mock Alerts)' : '🔴 PRODUCTION (Live Twilio Calls)'}`);
  console.log(`============================================================\n`);

  // Start Express API server
  const app = createServer();
  app.listen(config.PORT, () => {
    console.log(`🚀 Web Dashboard & API live at: http://localhost:${config.PORT}`);
  });

  // Start parallel monitoring worker engine
  const worker = new MonitorWorker();
  worker.start();
}

bootstrap().catch((err) => {
  console.error('Fatal initialization error:', err);
  process.exit(1);
});
