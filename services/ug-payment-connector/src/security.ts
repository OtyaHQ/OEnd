import { createHash, createHmac, timingSafeEqual } from "node:crypto";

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
  if (!constantTimeEqual(input.suppliedSecret, input.expectedSecret)) return false;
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
