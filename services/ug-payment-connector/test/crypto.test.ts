import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";

const testKey = randomBytes(32);
Object.assign(process.env, {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://localhost/test",
  REDIS_URL: "redis://localhost:6379",
  INTERNAL_SECRET: randomBytes(32).toString("hex"),
  INTERNAL_HMAC_SECRET: randomBytes(32).toString("hex"),
  PAYLOAD_ENCRYPTION_KEY: testKey.toString("hex"),
  OTYA_CALLBACK_URL: "https://example.invalid/callback",
  OTYA_CALLBACK_HMAC_SECRET: randomBytes(32).toString("hex")
});

const { encryptJson, decryptJson } = await import("../src/crypto.js");
const payload = { reference: "test", amount: 1000 };

test("encrypted payloads round trip and retain the existing format", () => {
  const encrypted = encryptJson(payload);
  assert.equal(encrypted.v, 1);
  assert.equal(encrypted.alg, "A256GCM");
  assert.equal(Buffer.from(encrypted.iv, "base64").length, 12);
  assert.equal(Buffer.from(encrypted.tag, "base64").length, 16);
  assert.deepEqual(decryptJson(encrypted), payload);
  assert.notEqual(encryptJson(payload).iv, encrypted.iv);
});

test("previous full-length encrypted payloads remain readable", () => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", testKey, iv, { authTagLength: 16 });
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  assert.deepEqual(decryptJson({
    v: 1,
    alg: "A256GCM",
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64")
  }), payload);
});

test("invalid encrypted payload parameters are rejected", () => {
  const encrypted = encryptJson(payload);
  const tag = Buffer.from(encrypted.tag, "base64");
  const iv = Buffer.from(encrypted.iv, "base64");
  for (const length of [0, 4, 8, 12, 15]) {
    assert.throws(() => decryptJson({ ...encrypted, tag: tag.subarray(0, length).toString("base64") }));
  }
  assert.throws(() => decryptJson({ ...encrypted, iv: iv.subarray(0, 8).toString("base64") }));
});

test("modified authenticated data is rejected", () => {
  const encrypted = encryptJson(payload);
  for (const field of ["iv", "tag", "ciphertext"] as const) {
    const bytes = Buffer.from(encrypted[field], "base64");
    bytes[0] = bytes[0]! ^ 1;
    assert.throws(() => decryptJson({ ...encrypted, [field]: bytes.toString("base64") }));
  }
});
