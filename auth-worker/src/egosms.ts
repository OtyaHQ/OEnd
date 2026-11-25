/**
 * Live EgoSMS transport owned by OID.
 * OID generates, stores, expires and verifies OTPs; EgoSMS only sends SMS.
 */
export interface EgoSmsSecretBinding { get(): Promise<string> }
export type EgoSmsSecret = string | EgoSmsSecretBinding;

export interface EgoSmsEnv {
  EGOSMS_USERNAME?: EgoSmsSecret;
  EGOSMS_PASSWORD?: EgoSmsSecret;
  EGOSMS_WEBHOOK_PATH_TOKEN?: EgoSmsSecret;
  EGOSMS_SENDER_ID?: string;
  EGOSMS_ENABLED?: string | boolean;
}

const EGOSMS_LIVE_ENDPOINT = "https://comms.egosms.co/api/v1/json/";
export const UGANDA_E164_PHONE_RE = /^\+256[0-9]{9}$/;

export class EgoSmsRejectedError extends Error {
  constructor() {
    super("EgoSMS rejected the request");
    this.name = "EgoSmsRejectedError";
  }
}
export class EgoSmsConfigurationError extends Error {
  constructor() {
    super("EgoSMS credentials or configuration are unavailable");
    this.name = "EgoSmsConfigurationError";
  }
}
export class EgoSmsOutcomeUnknownError extends Error {
  constructor() {
    super("EgoSMS did not return a conclusive response");
    this.name = "EgoSmsOutcomeUnknownError";
  }
}

export interface EgoSmsAccepted {
  trackingCode: string;
  cost?: number;
}

export async function resolveEgoSmsSecret(value: EgoSmsSecret | undefined): Promise<string> {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value.get !== "function") return "";
  try {
    const resolved = await value.get();
    return typeof resolved === "string" ? resolved.trim() : "";
  } catch {
    return "";
  }
}

async function credentials(env: EgoSmsEnv): Promise<{ username: string; password: string }> {
  const [username, password] = await Promise.all([
    resolveEgoSmsSecret(env.EGOSMS_USERNAME),
    resolveEgoSmsSecret(env.EGOSMS_PASSWORD),
  ]);
  if (!username || !password) throw new EgoSmsConfigurationError();
  return { username, password };
}

async function callEgoSms(
  env: EgoSmsEnv,
  method: "SendSms" | "Balance",
  extra: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const auth = await credentials(env);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(EGOSMS_LIVE_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        method,
        userdata: auth,
        ...extra,
      }),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
    // EgoSMS can return HTTP 200 for an API-level failure. Status is authoritative.
    if (payload?.Status === "Failed") throw new EgoSmsRejectedError();
    if (!response.ok || payload?.Status !== "OK") throw new EgoSmsOutcomeUnknownError();
    return payload;
  } catch (error) {
    if (
      error instanceof EgoSmsRejectedError
      || error instanceof EgoSmsConfigurationError
      || error instanceof EgoSmsOutcomeUnknownError
    ) throw error;
    // No automatic retry: the request may have reached EgoSMS before a timeout.
    throw new EgoSmsOutcomeUnknownError();
  } finally {
    clearTimeout(timeout);
  }
}

/** Send one live transactional SMS. No blind retry on ambiguous transport failures. */
export async function sendEgoSms(
  env: EgoSmsEnv,
  recipientE164: string,
  message: string,
): Promise<EgoSmsAccepted> {
  const enabled = env.EGOSMS_ENABLED === true || env.EGOSMS_ENABLED === "true";
  if (!enabled) throw new EgoSmsConfigurationError();
  if (!UGANDA_E164_PHONE_RE.test(recipientE164) || !message.trim() || message.length > 800) {
    throw new Error("Invalid Otya SMS request");
  }
  const senderId = env.EGOSMS_SENDER_ID?.trim() ?? "";
  if (senderId && !/^[A-Za-z0-9]{1,11}$/.test(senderId)) {
    throw new Error("Invalid configured EgoSMS sender ID");
  }
  const messageItem: Record<string, unknown> = {
    number: recipientE164.slice(1),
    message,
    priority: 1,
    // Omit senderid when blank so EgoSMS uses the approved account default.
    ...(senderId ? { senderid: senderId } : {}),
  };
  const payload = await callEgoSms(env, "SendSms", { msgdata: [messageItem] });
  const trackingCode = typeof payload.MsgFollowUpUniqueCode === "string"
    ? payload.MsgFollowUpUniqueCode.trim()
    : "";
  if (!trackingCode || trackingCode.length > 256) throw new EgoSmsOutcomeUnknownError();
  const costValue = payload.Cost;
  const cost = typeof costValue === "number"
    ? costValue
    : typeof costValue === "string" && costValue.trim()
      ? Number(costValue)
      : undefined;
  return {
    trackingCode,
    ...(cost !== undefined && Number.isFinite(cost) ? { cost } : {}),
  };
}

/** Read the Uganda local-wallet balance without sending a message. */
export async function getEgoSmsLocalBalance(env: EgoSmsEnv): Promise<number> {
  const payload = await callEgoSms(env, "Balance", { walletType: "Local" });
  const raw = payload.Balance;
  const balance = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(balance) || balance < 0) throw new EgoSmsOutcomeUnknownError();
  return balance;
}
