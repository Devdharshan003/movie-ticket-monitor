import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('3001').transform(Number),
  POLL_INTERVAL_SECONDS: z.string().default('30').transform(Number),
  SIMULATION_MODE: z.string().default('true').transform((v) => v === 'true'),
  DASHBOARD_AUTH_TOKEN: z.string().default('secret_token_123'),
  NOTIFY_PHONE_NUMBER: z.string().default('+919876543210'),
  NOTIFY_EMAIL: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().default('AC_MOCK_ACCOUNT_SID'),
  TWILIO_AUTH_TOKEN: z.string().default('mock_auth_token'),
  TWILIO_FROM_NUMBER: z.string().default('+12025550123'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional().transform((v) => (v ? Number(v) : undefined)),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  DATA_DIR: z.string().default(path.join(process.cwd(), 'data')),
});

export const config = envSchema.parse(process.env);
