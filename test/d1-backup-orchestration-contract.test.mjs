import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const workflow = read(".github/workflows/backup-core-auth-d1.yml");
const exporter = read("scripts/export-core-auth-d1.mjs");

test("the daily D1 workflow covers every production data owner", () => {
  assert.match(workflow, /cron: '15 4 \\* \\* \\*'/);
  for (const name of ["otya-end-db", "otya-id-db", "o-prod-db", "opoint-prod-db", "omy-play-prod-db"]) {
    assert.ok(exporter.includes(name) || workflow.includes(name), "backup target missing: " + name);
  }
  assert.match(workflow, /github.com\/OtyaHQ\/OPoint\.git/);
  assert.match(workflow, /github.com\/OtyaHQ\/Omy_Play\.git/);
});

test("all database snapshots are uploaded privately and verified by read-back", () => {
  for (const bucket of ["otya-core-backups", "otya-auth-backups", "otyapoint-backups"]) {
    assert.ok(workflow.includes(bucket), "private bucket missing: " + bucket);
  }
  assert.match(workflow, /wrangler@4\\.159\\.0 r2 object put/);
  assert.match(workflow, /wrangler@4\\.159\\.0 r2 object get/);
  assert.match(workflow, /ACTUAL_SHA256=\\\"?\$\\\(sha256sum/);
  assert.match(workflow, /ACTUAL_BYTES=\\\"?\$\\\(wc -c/);
  assert.match(workflow, /test "\$ACTUAL_SHA256" = "\$EXPECTED_SHA256"/);
  assert.match(workflow, /test "\$ACTUAL_BYTES" = "\$EXPECTED_BYTES"/);
  assert.match(workflow, /512 MiB/);
});
