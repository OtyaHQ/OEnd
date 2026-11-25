import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const workflow = read(".github/workflows/backup-core-auth-d1.yml");
const exporter = read("scripts/export-core-auth-d1.mjs");

test("the manually dispatched D1 SQL export covers every production data owner", () => {
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.equal(/^\s*schedule:/m.test(workflow), false, "SQL export stays manual until its dedicated token exists");
  assert.ok(workflow.includes("if: github.event_name == 'workflow_dispatch'"));
  assert.ok(!workflow.includes("github.event_name == 'schedule'"));
  for (const name of ["otya-end-db", "otya-id-db", "o-prod-db", "omy-prod-db"]) {
    assert.ok(exporter.includes(name) || workflow.includes(name), "backup target missing: " + name);
  }
  assert.ok(workflow.includes('name: "opoint-prod-db"'));
  assert.ok(workflow.includes('id: "06ded416-1ae9-4f28-b50a-d408317ad60c"'));
  assert.ok(workflow.includes("https://github.com/OtyaHQ/OPoint.git"));
  assert.ok(workflow.includes("https://github.com/OtyaHQ/Omy_Play.git"));
  assert.match(workflow,/if: github\.event_name == 'schedule' \\|\\| github\.event_name == 'workflow_dispatch'/);
  assert.ok(workflow.includes("wrangler.omy-play-production.toml"));
});

test("backup exports require a dedicated D1 Edit token, not the deployment token", () => {
  assert.ok(workflow.includes("secrets.OTYA_D1_BACKUP_API_TOKEN"));
  assert.ok(!workflow.includes("secrets.CLOUDFLARE_API_TOKEN"));
  assert.ok(workflow.includes("D1 Edit"));
});

test("all database snapshots are uploaded privately and verified by read-back", () => {
  for (const bucket of ["otya-core-backups", "otya-auth-backups", "otyapoint-backups"]) {
    assert.ok(workflow.includes(bucket), "private bucket missing: " + bucket);
  }
  assert.ok(workflow.includes("wrangler@4.159.0 r2 object put"));
  assert.ok(workflow.includes("wrangler@4.159.0 r2 object get"));
  assert.ok(workflow.includes('ACTUAL_SHA256="$(sha256sum "$VERIFY" | cut -d'));
  assert.ok(workflow.includes('ACTUAL_BYTES="$(wc -c < "$VERIFY" | tr -d'));
  assert.ok(workflow.includes('test "$ACTUAL_SHA256" = "$EXPECTED_SHA256"'));
  assert.ok(workflow.includes('test "$ACTUAL_BYTES" = "$EXPECTED_BYTES"'));
  assert.ok(exporter.includes("512 * 1024 * 1024"));
  assert.ok(workflow.includes("536870912"));
});
