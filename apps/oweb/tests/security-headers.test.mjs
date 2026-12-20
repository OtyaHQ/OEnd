import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("static Opoint browser workspace ships restrictive response security headers", async () => {
  const headers = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  assert.match(headers, /^\/\*\s/m);
  assert.match(headers, /Content-Security-Policy:.*default-src 'self'/);
  assert.match(headers, /script-src 'self'/);
  assert.match(headers, /style-src 'self'/);
  assert.match(headers, /connect-src 'self'/);
  assert.doesNotMatch(headers, /api\.github\.com/);
  assert.match(headers, /object-src 'none'/);
  assert.match(headers, /frame-ancestors 'none'/);
  assert.match(headers, /X-Content-Type-Options: nosniff/);
  assert.match(headers, /X-Frame-Options: DENY/);
  assert.match(headers, /Referrer-Policy: strict-origin-when-cross-origin/);
  assert.match(headers, /Permissions-Policy: camera=\(\), microphone=\(\), geolocation=\(\), payment=\(\)/);
  assert.match(headers, /Cross-Origin-Opener-Policy: same-origin/);
  assert.match(headers, /Cross-Origin-Resource-Policy: same-origin/);
  assert.doesNotMatch(headers, /unsafe-inline|unsafe-eval|Access-Control-Allow-Origin:\s*\*/i);
});
