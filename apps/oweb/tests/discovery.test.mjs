import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("OWeb is the Opoint browser client, not the corporate website or developer portal", async () => {
  const source = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  assert.match(source, /AUTHENTICATED OPOINT WORKSPACE/);
  assert.match(source, /same-origin server/);
  assert.match(readme, /public Otya corporate website/);
  assert.doesNotMatch(source, /api\.github\.com\/repos\/OtyaHQ\/Otya\/releases/);
  assert.doesNotMatch(source, /renderPortal/);
});

test("browser requests stay on same-origin OWeb authentication and API routes", async () => {
  const source = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(source, /fetch\(path/);
  assert.match(source, /credentials: "same-origin"/);
  assert.match(source, /cache: "no-store"/);
  assert.match(source, /\/api\/session/);
  assert.match(source, /\/api\/auth\/otp\/request/);
  assert.match(source, /\/api\/auth\/otp\/verify/);
  assert.match(source, /\/api\/logout/);
  assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB/);
  assert.doesNotMatch(source, /CLOUDFLARE_API_TOKEN|DATABASE_URL|PAYMENT_API_KEY/);
  assert.doesNotMatch(source, /https?:\/\//);
});

test("membership presentation prefers the canonical Opoint role_key field", async () => {
  const source = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(source, /const role = typeof membership\.role_key === "string"/);
  assert.match(source, /membership\.role_key\.trim\(\)/);
});
