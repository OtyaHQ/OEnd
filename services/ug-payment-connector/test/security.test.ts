import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  internalSignature,
  verifyInternalSignature,
  verifyWebhookHmac
} from "../src/security.js";

const rawBody = Buffer.from('{"referenceId":"A12345678","amountUgx":1000}');
const timestamp = "1700000000";
const nonce = "abcDEF0123456789_";
const hmacSecret = "internal-hmac-secret-that-is-at-least-32-characters";
const internalSecret = "internal-shared-secret-that-is-at-least-32-characters";

test("internal signature accepts the matching secret, body, nonce and timestamp", () => {
  const signature = internalSignature({
    method: "POST",
    url: "/api/collect/mtn",
    timestamp,
    nonce,
    rawBody,
    secret: hmacSecret
  });

  assert.equal(verifyInternalSignature({
    suppliedSecret: internalSecret,
    expectedSecret: internalSecret,
    signature,
    timestamp,
    nonce,
    method: "POST",
    url: "/api/collect/mtn",
    rawBody,
    hmacSecret,
    nowSeconds: Number(timestamp),
    clockSkewSeconds: 300
  }), true);
});

test("internal signature rejects tampering and expired timestamps", () => {
  const signature = internalSignature({
    method: "POST",
    url: "/api/collect/mtn",
    timestamp,
    nonce,
    rawBody,
    secret: hmacSecret
  });

  assert.equal(verifyInternalSignature({
    suppliedSecret: internalSecret,
    expectedSecret: internalSecret,
    signature,
    timestamp,
    nonce,
    method: "POST",
    url: "/api/collect/mtn",
    rawBody: Buffer.from("{}"),
    hmacSecret,
    nowSeconds: Number(timestamp),
    clockSkewSeconds: 300
  }), false);

  assert.equal(verifyInternalSignature({
    suppliedSecret: internalSecret,
    expectedSecret: internalSecret,
    signature,
    timestamp,
    nonce,
    method: "POST",
    url: "/api/collect/mtn",
    rawBody,
    hmacSecret,
    nowSeconds: Number(timestamp) + 1000,
    clockSkewSeconds: 300
  }), false);
});

test("webhook HMAC verifies the exact raw request bytes", () => {
  const secret = "provider-callback-secret";
  const signature = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  assert.equal(verifyWebhookHmac(rawBody, signature, secret), true);
  assert.equal(verifyWebhookHmac(Buffer.from("{}"), signature, secret), false);
});
