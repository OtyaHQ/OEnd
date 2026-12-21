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
  EGOSMS_MONITOR_ENABLED?: string | boolean;
  EGOSMS_READINESS_SERVICE_TOKEN?: EgoSmsSecret;
}

const EGOSMS_LIVE_ENDPOINT = "https://comms.egosms.co/api/v1/json/";
const MAX_PROVIDER_RESPONSE_BYTES = 64 * 1024;
const PROVIDER_DEADLINE_MS = 10_000;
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

async function readProviderResponse(response: Response): Promise<Record<string, unknown>> {
  const length = response.headers.get("content-length");
  if (response.redirected || (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_PROVIDER_RESPONSE_BYTES)) || !response.body) {
    throw new EgoSmsOutcomeUnknownError();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PROVIDER_RESPONSE_BYTES) {
        void reader.cancel().catch(() => {});
        throw new EgoSmsOutcomeUnknownError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new EgoSmsOutcomeUnknownError();
  return data as Record<string, unknown>;
}

async function callEgoSms(
  env: EgoSmsEnv,
  method: "SendSms" | "Balance",
  extra: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const auth = await credentials(env);
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const { response, payload } = await Promise.race([
      (async () => {
        const response = await fetch(EGOSMS_LIVE_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            method,
            userdata: auth,
            ...extra,
          }),
          signal: controller.signal,
          redirect: "error",
          cache: "no-store",
        });
        return { response, payload: await readProviderResponse(response) };
      })(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort();
          reject(new EgoSmsOutcomeUnknownError());
        }, PROVIDER_DEADLINE_MS);
      }),
    ]);
    // An HTTP failure (especially a gateway/server error) cannot establish
    // whether a send was processed. Only an explicit failure in a successful
    // HTTP response is a conclusive provider rejection.
    if (!response.ok) throw new EgoSmsOutcomeUnknownError();
    if (payload?.Status === "Failed") throw new EgoSmsRejectedError();
    if (payload?.Status !== "OK") throw new EgoSmsOutcomeUnknownError();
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
    if (timeout !== undefined) clearTimeout(timeout);
    controller.abort();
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
  // A send with an unusable callback credential would spend wallet credit
  // without a trustworthy delivery receipt. Keep this preflight fail-closed.
  const callbackToken = await resolveEgoSmsSecret(env.EGOSMS_WEBHOOK_PATH_TOKEN);
  if (!/^[a-f0-9]{64}$/.test(callbackToken)) throw new EgoSmsConfigurationError();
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
    ...(cost !== undefined && Number.isFinite(cost) && cost >= 0 ? { cost } : {}),
  };
}

/** Read the Uganda local-wallet balance without sending a message. */
export async function getEgoSmsLocalBalance(env: EgoSmsEnv): Promise<number> {
  const payload = await callEgoSms(env, "Balance", { walletType: "Local" });
  const raw = payload.Balance;
  const balance = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : Number.NaN;
  if (!Number.isFinite(balance) || balance < 0) throw new EgoSmsOutcomeUnknownError();
  return balance;
}

/** Operational signal only: check the funded local wallet without sending SMS.
 * Never return a balance, token, provider body, or user-specific identifier.
 * Callback format is not evidence that the provider URL matches the secret.
 */
export async function inspectEgoSmsReadiness(env: EgoSmsEnv): Promise<{
  provider: "available" | "rejected" | "unavailable";
  wallet: "funded" | "low" | "empty" | "unknown";
  callbackFormat: "valid" | "invalid";
  sendingEnabled: boolean;
} | null> {
  if (!(env.EGOSMS_MONITOR_ENABLED === true || env.EGOSMS_MONITOR_ENABLED === "true")) return null;
  const callbackFormat = /^[a-f0-9]{64}$/.test(await resolveEgoSmsSecret(env.EGOSMS_WEBHOOK_PATH_TOKEN)) ? "valid" : "invalid";
  const sendingEnabled = env.EGOSMS_ENABLED === true || env.EGOSMS_ENABLED === "true";
  try {
    const balance = await getEgoSmsLocalBalance(env);
    const wallet = balance === 0 ? "empty" : balance < 2000 ? "low" : "funded";
    return { provider: "available", wallet, callbackFormat, sendingEnabled };
  } catch (error) {
    const provider = error instanceof EgoSmsRejectedError ? "rejected" : "unavailable";
    return { provider, wallet: "unknown", callbackFormat, sendingEnabled };
  }
}

/** Private, read-only readiness. Provider credentials stay inside OID. */
export async function handleEgoSmsReadinessRequest(request: Request, env: EgoSmsEnv): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/internal/communications/egosms-readiness") return null;
  const reply = (body: object, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  if (request.method !== "GET" || url.search) return reply({ error: "invalid_request" }, 405);
  const expected = await resolveEgoSmsSecret(env.EGOSMS_READINESS_SERVICE_TOKEN);
  const provided = request.headers.get("x-otya-readiness-token") || "";
  if (!/^[a-f0-9]{64}$/.test(expected) || !/^[a-f0-9]{64}$/.test(provided)) return reply({ error: "unauthorized" }, 403);
  const [a, b] = await Promise.all([expected, provided].map(v => crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)).then(x => new Uint8Array(x))));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  if (diff !== 0) return reply({ error: "unauthorized" }, 403);
  const readiness = await inspectEgoSmsReadiness(env);
  if (!readiness) return reply({ status: "disabled" }, 200);
  return reply({ status: "checked", ...readiness }, 200);
}
