import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("OWeb staging is a separate unpublished Worker using only staging dependencies", () => {
  const staging = read("wrangler.staging.toml");
  assert.match(staging, /^name = "oweb-staging"$/m);
  assert.match(staging, /^workers_dev = false$/m);
  assert.match(staging, /^preview_urls = false$/m);
  assert.doesNotMatch(staging, /^(?:routes?|route)\s*=/m);
  assert.match(staging, /binding = "OID"\s+service = "oid-staging"/);
  assert.match(staging, /binding = "OPOINT_API"\s+service = "opoint-api-staging"/);
  assert.doesNotMatch(staging, /^service = "(?:oid|opoint)"$/m);
  assert.equal([...staging.matchAll(/^\[\[services\]\]$/gm)].length, 2);
});

test("existing production Worker identity and bindings remain unchanged", () => {
  const production = read("wrangler.toml");
  assert.match(production, /^name = "oweb"$/m);
  assert.match(production, /binding = "OID"\s+service = "oid"/);
  assert.match(production, /binding = "OPOINT_API"\s+service = "opoint"/);
  assert.doesNotMatch(production, /service = ".*staging"/);
});
