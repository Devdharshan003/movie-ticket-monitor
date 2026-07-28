"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
const zod_1 = require("zod");
dotenv_1.default.config();
const envSchema = zod_1.z.object({
    PORT: zod_1.z.string().default('3001').transform(Number),
    POLL_INTERVAL_SECONDS: zod_1.z.string().default('30').transform(Number),
    SIMULATION_MODE: zod_1.z.string().default('true').transform((v) => v === 'true'),
    DASHBOARD_AUTH_TOKEN: zod_1.z.string().default('secret_token_123'),
    NOTIFY_PHONE_NUMBER: zod_1.z.string().default('+919876543210'),
    NOTIFY_EMAIL: zod_1.z.string().optional(),
    TWILIO_ACCOUNT_SID: zod_1.z.string().default('AC_MOCK_ACCOUNT_SID'),
    TWILIO_AUTH_TOKEN: zod_1.z.string().default('mock_auth_token'),
    TWILIO_FROM_NUMBER: zod_1.z.string().default('+12025550123'),
    SMTP_HOST: zod_1.z.string().optional(),
    SMTP_PORT: zod_1.z.string().optional().transform((v) => (v ? Number(v) : undefined)),
    SMTP_USER: zod_1.z.string().optional(),
    SMTP_PASS: zod_1.z.string().optional(),
    DATA_DIR: zod_1.z.string().default(path_1.default.join(process.cwd(), 'data')),
});
exports.config = envSchema.parse(process.env);
