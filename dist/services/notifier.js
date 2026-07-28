"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotifierService = void 0;
const twilio_1 = __importDefault(require("twilio"));
const nodemailer_1 = __importDefault(require("nodemailer"));
const config_js_1 = require("../config.js");
const index_js_1 = require("../db/index.js");
let twilioClient = null;
if (!config_js_1.config.SIMULATION_MODE && config_js_1.config.TWILIO_ACCOUNT_SID && config_js_1.config.TWILIO_AUTH_TOKEN && !config_js_1.config.TWILIO_ACCOUNT_SID.startsWith('AC_MOCK')) {
    try {
        twilioClient = (0, twilio_1.default)(config_js_1.config.TWILIO_ACCOUNT_SID, config_js_1.config.TWILIO_AUTH_TOKEN);
    }
    catch (err) {
        console.warn('[Notifier] Failed to initialize Twilio client, defaulting to simulation mode.');
    }
}
class NotifierService {
    /**
     * Main alert trigger executed immediately upon availability detection.
     * Dispatches Voice Call (with retries), SMS, and Email simultaneously.
     */
    async notifyAvailability(target) {
        console.log(`\n=============================================================`);
        console.log(`🚨 ALERT! TICKET AVAILABILITY DETECTED FOR: ${target.movie_name}`);
        console.log(`Theatre: ${target.theatre_name} (${target.auditorium})`);
        console.log(`Date: ${target.show_date}`);
        console.log(`=============================================================\n`);
        // Dispatch all channels concurrently for maximum speed (PRD Section 6.4)
        await Promise.allSettled([
            this.triggerVoiceCallWithRetries(target),
            this.sendSMS(target),
            this.sendEmail(target),
        ]);
    }
    /**
     * Triggers Twilio Voice call with PRD Section 6.5 retry policy:
     * Call attempt 1 -> wait 30s -> Call attempt 2 -> wait 30s -> Call attempt 3 max
     */
    async triggerVoiceCallWithRetries(target) {
        const maxAttempts = 3;
        const voiceScript = `Attention. ${target.movie_name} tickets are now available. Theatre: ${target.theatre_name} auditorium ${target.auditorium}. Booking date: ${target.show_date}. Please book your tickets immediately.`;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            const now = new Date().toISOString();
            console.log(`[Notifier] Voice Call attempt ${attempt}/${maxAttempts} for target ${target.id}...`);
            if (config_js_1.config.SIMULATION_MODE || !twilioClient) {
                console.log(`[SIMULATION CALL] Phone Call Placed to: ${target.phone_number}`);
                console.log(`[SIMULATION SCRIPT]: "${voiceScript}"`);
                index_js_1.NotificationRepository.add({
                    target_id: target.id,
                    channel: 'call',
                    attempt_number: attempt,
                    status: 'delivered',
                    sent_at: now,
                    details: `Simulated Voice Call successfully completed. Script: "${voiceScript}"`,
                });
                // In simulation mode, 1 successful call simulation is sufficient
                break;
            }
            else {
                try {
                    // Generate inline TwiML for speech synthesis
                    const twiml = `<Response><Say voice="alice" rate="95%">${voiceScript}</Say><Pause length="1"/><Say voice="alice">${voiceScript}</Say></Response>`;
                    const call = await twilioClient.calls.create({
                        twiml,
                        to: target.phone_number,
                        from: config_js_1.config.TWILIO_FROM_NUMBER,
                    });
                    console.log(`[Twilio Call] Initiated SID: ${call.sid}, status: ${call.status}`);
                    index_js_1.NotificationRepository.add({
                        target_id: target.id,
                        channel: 'call',
                        attempt_number: attempt,
                        status: 'sent',
                        sent_at: now,
                        details: `Twilio Voice Call SID: ${call.sid}, status: ${call.status}`,
                    });
                    // If call succeeded on attempt, break retry loop
                    break;
                }
                catch (error) {
                    console.error(`[Notifier] Twilio Voice Call attempt ${attempt} failed:`, error.message);
                    index_js_1.NotificationRepository.add({
                        target_id: target.id,
                        channel: 'call',
                        attempt_number: attempt,
                        status: 'failed',
                        sent_at: now,
                        details: `Call error: ${error.message}`,
                    });
                    if (attempt < maxAttempts) {
                        console.log(`[Notifier] Waiting 30 seconds before voice call retry...`);
                        await new Promise((resolve) => setTimeout(resolve, 30000));
                    }
                }
            }
        }
    }
    /**
     * Sends SMS with direct link into booking flow (PRD Section 6.4)
     */
    async sendSMS(target) {
        const now = new Date().toISOString();
        const smsBody = `🚨 TICKET ALERT! ${target.movie_name} tickets are NOW AVAILABLE at ${target.theatre_name} (${target.auditorium}) for ${target.show_date}!\n\nBook immediately: ${target.booking_url}`;
        if (config_js_1.config.SIMULATION_MODE || !twilioClient) {
            console.log(`[SIMULATION SMS] To: ${target.phone_number}`);
            console.log(`[SIMULATION SMS CONTENT]:\n${smsBody}`);
            index_js_1.NotificationRepository.add({
                target_id: target.id,
                channel: 'sms',
                attempt_number: 1,
                status: 'delivered',
                sent_at: now,
                details: `Simulated SMS dispatched with link: ${target.booking_url}`,
            });
        }
        else {
            try {
                const msg = await twilioClient.messages.create({
                    body: smsBody,
                    to: target.phone_number,
                    from: config_js_1.config.TWILIO_FROM_NUMBER,
                });
                console.log(`[Twilio SMS] Sent SID: ${msg.sid}`);
                index_js_1.NotificationRepository.add({
                    target_id: target.id,
                    channel: 'sms',
                    attempt_number: 1,
                    status: 'sent',
                    sent_at: now,
                    details: `Twilio SMS SID: ${msg.sid}`,
                });
            }
            catch (error) {
                console.error(`[Notifier] Twilio SMS failed:`, error.message);
                index_js_1.NotificationRepository.add({
                    target_id: target.id,
                    channel: 'sms',
                    attempt_number: 1,
                    status: 'failed',
                    sent_at: now,
                    details: `SMS error: ${error.message}`,
                });
            }
        }
    }
    /**
     * Optional backup email alert
     */
    async sendEmail(target) {
        const emailAddr = config_js_1.config.NOTIFY_EMAIL;
        if (!emailAddr)
            return;
        const now = new Date().toISOString();
        const subject = `🚨 TICKET ALERT: ${target.movie_name} Available at ${target.theatre_name}!`;
        const text = `${target.movie_name} tickets for ${target.show_date} at ${target.theatre_name} (${target.auditorium}) are now bookable!\n\nDirect Link: ${target.booking_url}`;
        if (config_js_1.config.SIMULATION_MODE || !config_js_1.config.SMTP_HOST) {
            console.log(`[SIMULATION EMAIL] To: ${emailAddr} | Subject: ${subject}`);
            index_js_1.NotificationRepository.add({
                target_id: target.id,
                channel: 'email',
                attempt_number: 1,
                status: 'delivered',
                sent_at: now,
                details: `Simulated Email dispatched to ${emailAddr}`,
            });
        }
        else {
            try {
                const transporter = nodemailer_1.default.createTransport({
                    host: config_js_1.config.SMTP_HOST,
                    port: config_js_1.config.SMTP_PORT || 587,
                    secure: config_js_1.config.SMTP_PORT === 465,
                    auth: {
                        user: config_js_1.config.SMTP_USER,
                        pass: config_js_1.config.SMTP_PASS,
                    },
                });
                await transporter.sendMail({
                    from: `"Ticket Monitor Bot" <${config_js_1.config.SMTP_USER}>`,
                    to: emailAddr,
                    subject,
                    text,
                });
                console.log(`[Email] Sent successfully to ${emailAddr}`);
                index_js_1.NotificationRepository.add({
                    target_id: target.id,
                    channel: 'email',
                    attempt_number: 1,
                    status: 'sent',
                    sent_at: now,
                    details: `Email sent to ${emailAddr}`,
                });
            }
            catch (error) {
                console.error(`[Notifier] Email sending failed:`, error.message);
                index_js_1.NotificationRepository.add({
                    target_id: target.id,
                    channel: 'email',
                    attempt_number: 1,
                    status: 'failed',
                    sent_at: now,
                    details: `Email error: ${error.message}`,
                });
            }
        }
    }
}
exports.NotifierService = NotifierService;
