import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const readme = read("README.md");
const architecture = read("docs/ARCHITECTURE.md");
const productDocs = read("docs/WEB_PORTAL_AND_OPPOINT_CLIENT.md");

test("Opoint has exactly one active company-only deployment profile", () => {
  for (const source of [readme, architecture, productDocs]) {
    assert.match(source, /otya_ecosystem/);
    assert.match(source, /retired `customer_owned` profile/i);
    assert.match(source, /company-only/i);
  }
  assert.match(readme, /shared multi-customer SaaS/);
  assert.match(architecture, /shared multi-customer SaaS/);
  assert.match(productDocs, /shared cross-customer tenant pool/);
  assert.match(architecture, /current Otya-operated Opoint environment/);
});

test("Atlas Web is the staff workspace; compatibility and public surfaces remain separate", () => {
  assert.match(readme, /Atlas Web is the authenticated browser workspace/);
  assert.match(readme, /OWeb and OPoint are implementation and compatibility names, not separate products/);
  assert.match(architecture, /public Otya corporate website stays on the existing OEnd asset route/);
  assert.match(architecture, /OHub remains the public developer and partner documentation surface/);
  assert.doesNotMatch(readme, /official public Otya website/);
});

test("browser does not store credentials or connect directly to the business database", () => {
  assert.match(readme, /same-origin OWeb routes/);
  assert.match(readme, /server-side BFF/);
  assert.match(readme, /never connect directly to the business database/i);
  assert.match(architecture, /host-only.*Secure.*HttpOnly/s);
  assert.match(architecture, /exact same-origin.*Origin/);
  assert.match(architecture, /browser JavaScript calls same-origin OWeb routes only/i);
});

test("OWeb documentation distinguishes the implemented identity milestone from unfinished business operations", () => {
  for (const source of [readme, architecture, productDocs]) {
    assert.match(source, /OTP/);
    assert.match(source, /HttpOnly/);
    assert.match(source, /company membership/i);
    assert.match(source, /not yet|does not yet|still required|not complete/i);
  }
  assert.match(productDocs, /read-only Opoint routes/);
  assert.match(productDocs, /does not issue business writes/);
});
