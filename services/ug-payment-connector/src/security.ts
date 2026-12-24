import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Node may merge duplicate headers into comma-delimited strings. Read exact
// raw header pairs and fail closed on duplicates, oversize or missing values.
export function singleSecurityHeader(rawHeaders: readonly string[], name: string, limit = 8192): string {
  let result = "";
  let count = 0;
  for (let i = 0; i + 1 < rawHeaders.length; i += 2) {
    const field = rawHeaders[i], value = rawHeaders[i + 1];
    if (field === undefined || value === undefined) return "";
    if (field.toLowerCase() !== name.toLowerCase()) continue;
    count++;
    result = value;
  }
  return count === 1 && result.length > 0 && result.length <= limit && !/[\u0000-\u001f\u007f,]/.test(result) ? result : "";
}

function constantTimeEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b) && left.length === right.length;
}

export function internalSignature(input: {
  method: string;
  url: string;
  timestamp: string;
  nonce: string;
  rawBody: Buffer;
  secret: string;
}): string {
  const bodyHash = createHash("sha256").update(input.rawBody).digest("hex");
  const canonical = [
    input.method.toUpperCase(),
    input.url,
    input.timestamp,
    input.nonce,
    bodyHash
  ].join("\n");
  return "sha256=" + createHmac("sha256", input.secret).update(canonical).digest("hex");
}

export function verifyInternalSignature(input: {
  suppliedSecret: string;
  expectedSecret: string;
  signature: string;
  timestamp: string;
  nonce: string;
  method: string;
  url: string;
  rawBody: Buffer;
  hmacSecret: string;
  clockSkewSeconds: number;
  nowSeconds?: number;
}): boolean {
  if (!input.suppliedSecret || !input.expectedSecret || input.suppliedSecret.length > 8192 ||
      !/^sha256=[a-f0-9]{64}$/.test(input.signature) ||
      !constantTimeEqual(input.suppliedSecret, input.expectedSecret)) return false;
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(input.nonce)) return false;
  if (!/^[0-9]{10}$/.test(input.timestamp)) return false;

  const timestamp = Number(input.timestamp);
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > input.clockSkewSeconds) return false;

  const expected = internalSignature({
    method: input.method,
    url: input.url,
    timestamp: input.timestamp,
    nonce: input.nonce,
    rawBody: input.rawBody,
    secret: input.hmacSecret
  });
  return constantTimeEqual(input.signature, expected);
}

export function verifyWebhookHmac(rawBody: Buffer, signature: string, secret: string): boolean {
  if (!secret || !/^sha256=[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  return constantTimeEqual(signature, expected);
}
