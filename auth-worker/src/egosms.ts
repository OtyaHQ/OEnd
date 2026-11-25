/** EgoSMS transport: OID owns OTPs; this module only sends SMS. */
export interface EgoSmsEnv {
  EGOSMS_USERNAME?: string; EGOSMS_PASSWORD?: string; EGOSMS_SENDER_ID?: string;
  EGOSMS_ENV?: string; EGOSMS_ENABLED?: string | boolean;
}
export class EgoSmsRejectedError extends Error {
  constructor() { super("EgoSMS rejected the SMS request"); this.name = "EgoSmsRejectedError"; }
}
export class EgoSmsConfigurationError extends Error {
  constructor() { super("EgoSMS is not configured or enabled"); this.name = "EgoSmsConfigurationError"; }
}
export interface EgoSmsAccepted { trackingCode: string; cost?: number; }
function endpointFor(environment?: string): string {
  const mode = (environment ?? "sandbox").trim().toLowerCase();
  if (mode === "sandbox") return "https://comms-test.pahappa.net/api/v1/json/";
  if (mode === "live") return "https://comms.egosms.co/api/v1/json/";
  throw new EgoSmsConfigurationError();
}
/** Sends one SMS. EgoSMS does not document a send idempotency-key field. */
export async function sendEgoSms(env: EgoSmsEnv, recipientE164: string, message: string): Promise<EgoSmsAccepted> {
  const username = env.EGOSMS_USERNAME?.trim() ?? "";
  const password = env.EGOSMS_PASSWORD ?? "";
  const senderId = env.EGOSMS_SENDER_ID?.trim() ?? "";
  const enabled = env.EGOSMS_ENABLED === true || env.EGOSMS_ENABLED === "true";
  if (!enabled || !username || !password || !/^[A-Za-z0-9]{1,11}$/.test(senderId)) throw new EgoSmsConfigurationError();
  if (!/^\\+256[0-9]{9}$/.test(recipientE164) || !message.trim() || message.length > 800) throw new Error("Invalid Otya SMS request");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(endpointFor(env.EGOSMS_ENV), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        method: "SendSms", userdata: { username, password },
        msgdata: [{ number: recipientE164.slice(1), message, senderid: senderId, priority: 1 }],
      }),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null) as {
      Status?: unknown; MsgFollowUpUniqueCode?: unknown; Cost?: unknown;
    } | null;
    // EgoSMS may return HTTP 200 while reporting Status=Failed.
    if (payload?.Status === "Failed") throw new EgoSmsRejectedError();
    if (!response.ok || payload?.Status !== "OK") throw new Error("EgoSMS outcome is unknown");
    const trackingCode = typeof payload.MsgFollowUpUniqueCode === "string" ? payload.MsgFollowUpUniqueCode.trim() : "";
    if (!trackingCode || trackingCode.length > 256) throw new Error("EgoSMS outcome is unknown");
    const cost = typeof payload.Cost === "number" && Number.isFinite(payload.Cost) ? payload.Cost : undefined;
    return { trackingCode, ...(cost !== undefined ? { cost } : {}) };
  } catch (error) {
    if (error instanceof EgoSmsRejectedError || error instanceof EgoSmsConfigurationError) throw error;
    // A timeout or malformed response is UNKNOWN. Callers must not blindly resend.
    throw new Error("EgoSMS outcome is unknown");
  } finally { clearTimeout(timeout); }
}
