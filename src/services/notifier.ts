import twilio from 'twilio';
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { Target, NotificationRepository } from '../db/index.js';

export class NotifierService {
  private getTwilioClient(): twilio.Twilio | null {
    if (config.SIMULATION_MODE) return null;

    const sid = (config.TWILIO_ACCOUNT_SID || '').trim();
    const token = (config.TWILIO_AUTH_TOKEN || '').trim();

    if (!sid || !token || sid.startsWith('AC_MOCK')) return null;

    try {
      return twilio(sid, token);
    } catch (err: any) {
      console.warn('[Notifier] Failed to initialize Twilio client:', err.message);
      return null;
    }
  }

  /**
   * Main alert trigger executed immediately upon availability detection.
   * Dispatches Voice Call (with retries), SMS, and Email simultaneously.
   */
  async notifyAvailability(target: Target): Promise<void> {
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
  private async triggerVoiceCallWithRetries(target: Target): Promise<void> {
    const maxAttempts = 3;
    const voiceScript = `Attention. ${target.movie_name} tickets are now available. Theatre: ${target.theatre_name} auditorium ${target.auditorium}. Booking date: ${target.show_date}. Please book your tickets immediately.`;
    const twilioClient = this.getTwilioClient();

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const now = new Date().toISOString();
      console.log(`[Notifier] Voice Call attempt ${attempt}/${maxAttempts} for target ${target.id}...`);

      if (config.SIMULATION_MODE || !twilioClient) {
        console.log(`[SIMULATION CALL] Phone Call Placed to: ${target.phone_number}`);
        console.log(`[SIMULATION SCRIPT]: "${voiceScript}"`);

        NotificationRepository.add({
          target_id: target.id,
          channel: 'call',
          attempt_number: attempt,
          status: 'delivered',
          sent_at: now,
          details: `Simulated Voice Call successfully completed. Script: "${voiceScript}"`,
        });

        break;
      } else {
        try {
          // Generate inline TwiML for speech synthesis
          const twiml = `<Response><Say voice="alice" rate="95%">${voiceScript}</Say><Pause length="1"/><Say voice="alice">${voiceScript}</Say></Response>`;

          const call = await twilioClient.calls.create({
            twiml,
            to: target.phone_number.trim(),
            from: config.TWILIO_FROM_NUMBER.trim(),
          });

          console.log(`[Twilio Call SUCCESS] Initiated SID: ${call.sid}, status: ${call.status}`);

          NotificationRepository.add({
            target_id: target.id,
            channel: 'call',
            attempt_number: attempt,
            status: 'sent',
            sent_at: now,
            details: `Twilio Voice Call SID: ${call.sid}, status: ${call.status}`,
          });

          break;
        } catch (error: any) {
          const errDetail = `Code: ${error.code || 'N/A'}, Status: ${error.status || 'N/A'}, Message: ${error.message}`;
          console.error(`[Notifier] Twilio Voice Call attempt ${attempt} failed: ${errDetail}`);

          NotificationRepository.add({
            target_id: target.id,
            channel: 'call',
            attempt_number: attempt,
            status: 'failed',
            sent_at: now,
            details: errDetail,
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
  async sendSMS(target: Target): Promise<void> {
    const now = new Date().toISOString();
    const smsBody = `🚨 TICKET ALERT! ${target.movie_name} tickets are NOW AVAILABLE at ${target.theatre_name} (${target.auditorium}) for ${target.show_date}!\n\nBook immediately: ${target.booking_url}`;
    const twilioClient = this.getTwilioClient();

    if (config.SIMULATION_MODE || !twilioClient) {
      console.log(`[SIMULATION SMS] To: ${target.phone_number}`);
      console.log(`[SIMULATION SMS CONTENT]:\n${smsBody}`);

      NotificationRepository.add({
        target_id: target.id,
        channel: 'sms',
        attempt_number: 1,
        status: 'delivered',
        sent_at: now,
        details: `Simulated SMS dispatched with link: ${target.booking_url}`,
      });
    } else {
      try {
        const msg = await twilioClient.messages.create({
          body: smsBody,
          to: target.phone_number.trim(),
          from: config.TWILIO_FROM_NUMBER.trim(),
        });

        console.log(`[Twilio SMS SUCCESS] Sent SID: ${msg.sid}`);

        NotificationRepository.add({
          target_id: target.id,
          channel: 'sms',
          attempt_number: 1,
          status: 'sent',
          sent_at: now,
          details: `Twilio SMS SID: ${msg.sid}`,
        });
      } catch (error: any) {
        const errDetail = `Code: ${error.code || 'N/A'}, Status: ${error.status || 'N/A'}, Message: ${error.message}`;
        console.error(`[Notifier] Twilio SMS failed: ${errDetail}`);

        NotificationRepository.add({
          target_id: target.id,
          channel: 'sms',
          attempt_number: 1,
          status: 'failed',
          sent_at: now,
          details: errDetail,
        });
      }
    }
  }

  /**
   * Optional backup email alert
   */
  async sendEmail(target: Target): Promise<void> {
    const emailAddr = config.NOTIFY_EMAIL;
    if (!emailAddr) return;

    const now = new Date().toISOString();
    const subject = `🚨 TICKET ALERT: ${target.movie_name} Available at ${target.theatre_name}!`;
    const text = `${target.movie_name} tickets for ${target.show_date} at ${target.theatre_name} (${target.auditorium}) are now bookable!\n\nDirect Link: ${target.booking_url}`;

    if (config.SIMULATION_MODE || !config.SMTP_HOST) {
      console.log(`[SIMULATION EMAIL] To: ${emailAddr} | Subject: ${subject}`);

      NotificationRepository.add({
        target_id: target.id,
        channel: 'email',
        attempt_number: 1,
        status: 'delivered',
        sent_at: now,
        details: `Simulated Email dispatched to ${emailAddr}`,
      });
    } else {
      try {
        const transporter = nodemailer.createTransport({
          host: config.SMTP_HOST,
          port: config.SMTP_PORT || 587,
          secure: config.SMTP_PORT === 465,
          auth: {
            user: config.SMTP_USER,
            pass: config.SMTP_PASS,
          },
        });

        await transporter.sendMail({
          from: `"Ticket Monitor Bot" <${config.SMTP_USER}>`,
          to: emailAddr,
          subject,
          text,
        });

        console.log(`[Email] Sent successfully to ${emailAddr}`);

        NotificationRepository.add({
          target_id: target.id,
          channel: 'email',
          attempt_number: 1,
          status: 'sent',
          sent_at: now,
          details: `Email sent to ${emailAddr}`,
        });
      } catch (error: any) {
        console.error(`[Notifier] Email sending failed: ${error.message}`);
        NotificationRepository.add({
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
