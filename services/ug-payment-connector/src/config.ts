import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: process.env.OTYA_ENV_FILE || ".env" });
const bool = z.string().optional().default("false").transform((value) => value === "true");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  INTERNAL_SECRET: z.string().min(32),
  INTERNAL_HMAC_SECRET: z.string().min(32),
  INTERNAL_AUTH_CLOCK_SKEW_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
  PAYLOAD_ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/),
  OTYA_CALLBACK_URL: z.string().url(),
  OTYA_CALLBACK_HMAC_SECRET: z.string().min(32),
  PAYMENT_COLLECTIONS_ENABLED: bool,
  PAYMENT_DISBURSEMENTS_ENABLED: bool,
  SMS_ENABLED: bool,
  MAX_COLLECTION_UGX: z.coerce.number().int().positive().default(500000),
  MAX_DISBURSEMENT_UGX: z.coerce.number().int().positive().default(250000),
  WEBHOOK_MTN_MODE: z.enum(["disabled", "hmac-sha256"]).default("disabled"),
  WEBHOOK_MTN_SECRET: z.string().optional().default(""),
  WEBHOOK_AIRTEL_MODE: z.enum(["disabled", "hmac-sha256"]).default("disabled"),
  WEBHOOK_AIRTEL_SECRET: z.string().optional().default(""),
  WEBHOOK_INTERSWITCH_MODE: z.enum(["disabled", "hmac-sha256"]).default("disabled"),
  WEBHOOK_INTERSWITCH_SECRET: z.string().optional().default("")
});

export const config = schema.parse(process.env);
if (config.NODE_ENV === "production" && config.HOST !== "127.0.0.1") {
  throw new Error("Production connector must bind to loopback behind an approved private authenticated ingress.");
}

// AWS is reserved for Uganda mobile-money adapters. Legacy messaging and biller
// code is retained for review, but cannot be enabled on this runtime.
if (config.SMS_ENABLED || config.WEBHOOK_INTERSWITCH_MODE !== "disabled") {
  throw new Error("AWS connector is restricted to MTN and Airtel; SMS and Interswitch must stay disabled.");
}
