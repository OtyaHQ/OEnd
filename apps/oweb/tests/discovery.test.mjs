import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("OWeb is the Opoint browser client, not the corporate website or developer portal", async () => {
  const source = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  assert.match(source, /AUTHENTICATED OPOINT WORKSPACE/);
  assert.match(source, /contact your Otya administrator/i); // Security is tested against the actual requests below, not error-screen wording.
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

test("the single company is selected without requiring a company picker", async () => {
  const source = await readFile(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(source, /if \(memberships\.length > 1\) section\.append\(companyLabel, company\)/);
  assert.match(source, /new URLSearchParams\(\{ companyId: selected \}\)/);
});

test("the static browser build excludes server-only code", async () => {
  const { execFileSync } = await import("node:child_process");
  const { existsSync, readdirSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/build.mjs", import.meta.url))]);
  const dist = new URL("../dist/src/", import.meta.url);
  assert.deepEqual(readdirSync(dist).sort(), ["config.js", "main.js", "styles.css"]);
  assert.equal(existsSync(new URL("server/", dist)), false);
  assert.equal(existsSync(new URL("worker.mjs", dist)), false);
});
