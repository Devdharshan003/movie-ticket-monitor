import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('3001').transform((v) => Number(v.trim())),
  POLL_INTERVAL_SECONDS: z.string().default('30').transform((v) => Number(v.trim())),
  SIMULATION_MODE: z.string().default('true').transform((v) => v.trim() === 'true'),
  DASHBOARD_AUTH_TOKEN: z.string().default('secret_token_123').transform((v) => v.trim()),
  NOTIFY_PHONE_NUMBER: z.string().default('+919876543210').transform((v) => v.trim()),
  NOTIFY_EMAIL: z.string().optional().transform((v) => v?.trim()),
  TWILIO_ACCOUNT_SID: z.string().default('AC_MOCK_ACCOUNT_SID').transform((v) => v.trim()),
  TWILIO_AUTH_TOKEN: z.string().default('mock_auth_token').transform((v) => v.trim()),
  TWILIO_FROM_NUMBER: z.string().default('+12025550123').transform((v) => v.trim()),
  SMTP_HOST: z.string().optional().transform((v) => v?.trim()),
  SMTP_PORT: z.string().optional().transform((v) => (v ? Number(v.trim()) : undefined)),
  SMTP_USER: z.string().optional().transform((v) => v?.trim()),
  SMTP_PASS: z.string().optional().transform((v) => v?.trim()),
  DATA_DIR: z.string().default(path.join(process.cwd(), 'data')).transform((v) => v.trim()),
});

export const config = envSchema.parse(process.env);
