"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_js_1 = require("./config.js");
const server_js_1 = require("./api/server.js");
const monitorWorker_js_1 = require("./services/monitorWorker.js");
async function bootstrap() {
    console.log(`\n============================================================`);
    console.log(`🎬 Movie Ticket Availability Monitor & Voice Alert Bot v1.0`);
    console.log(`============================================================`);
    console.log(`Target Movie : Spider-Man: Brand New Day`);
    console.log(`Show Date    : 30 August 2026`);
    console.log(`Poll SLA     : ${config_js_1.config.POLL_INTERVAL_SECONDS}s (with randomized jitter)`);
    console.log(`Mode         : ${config_js_1.config.SIMULATION_MODE ? '🧪 SIMULATION (Mock Alerts)' : '🔴 PRODUCTION (Live Twilio Calls)'}`);
    console.log(`============================================================\n`);
    // Start Express API server
    const app = (0, server_js_1.createServer)();
    app.listen(config_js_1.config.PORT, () => {
        console.log(`🚀 Web Dashboard & API live at: http://localhost:${config_js_1.config.PORT}`);
    });
    // Start parallel monitoring worker engine
    const worker = new monitorWorker_js_1.MonitorWorker();
    worker.start();
}
bootstrap().catch((err) => {
    console.error('Fatal initialization error:', err);
    process.exit(1);
});
