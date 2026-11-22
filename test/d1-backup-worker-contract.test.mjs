import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DATABASE_TARGETS, MAX_BACKUP_BYTES, buildBackupObjectKey } from "../src/d1-backup-worker/targets.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const worker = read("src/d1-backup-worker/index.mjs");
const config = read("wrangler.d1-backup.toml");
const legacyWorkflow = read(".github/workflows/backup-core-auth-d1.yml");

test("the backend backup inventory covers all seven production D1 databases", () => {
  assert.equal(DATABASE_TARGETS.length, 7);
  assert.equal(new Set(DATABASE_TARGETS.map(target => target.id)).size, 7);
  assert.deepEqual(DATABASE_TARGETS.map(target => target.name), [
    "otya-end-db",
    "otya-id-db",
    "o-prod-db",
    "opoint-prod-db",
    "omy-play-prod-db",
    "otya-store-db",
    "otya-auth-db",
  ]);
  assert.equal(DATABASE_TARGETS.find(target => target.name === "otya-store-db").legacy, true);
  assert.equal(DATABASE_TARGETS.find(target => target.name === "otya-auth-db").legacy, true);
});

test("all production D1 exports stay within the existing 512 MiB safety boundary", () => {
  assert.equal(MAX_BACKUP_BYTES, 536870912);
  assert.ok(worker.includes("MAX_BACKUP_BYTES"));
  assert.ok(worker.includes("pipeThrough(new TransformStream"));
});

test("backup object keys are unique, scoped and reject unsafe input", () => {
  const key = buildBackupObjectKey("otya-end-db", "2026-11-22", "instance_123");
  assert.equal(key, "d1/otya-end-db/2026-11-22/backup-instance_123.sql");
  assert.throws(() => buildBackupObjectKey("../database", "2026-11-22", "instance_123"), /databaseName/);
  assert.throws(() => buildBackupObjectKey("otya-end-db", "22-11-2026", "instance_123"), /YYYY-MM-DD/);
  assert.throws(() => buildBackupObjectKey("otya-end-db", "2026-11-22", "../instance"), /instanceId/);
});

test("the Worker streams D1 exports to private R2 and verifies stored size and ETag", () => {
  assert.ok(worker.includes('output_format: "polling"'));
  assert.ok(worker.includes("current_bookmark: bookmark"));
  assert.ok(worker.includes('dump_options: { compatibility: "d1" }'));
  assert.ok(worker.includes("bucket.put(objectKey"));
  assert.ok(worker.includes("bucket.head(objectKey)"));
  assert.ok(worker.includes("stored.etag !== uploaded.etag"));
  assert.ok(worker.includes("restoreCertified: false"));
});

test("the backup Worker is private and keeps its API token in Cloudflare Secrets Store", () => {
  assert.ok(config.includes('name = "otya-d1-backup"'));
  assert.ok(config.includes("workers_dev = false"));
  assert.ok(!config.includes("[[routes]]"));
  assert.ok(!config.includes("[triggers]"));
  assert.ok(config.includes('binding = "D1_BACKUP_API_TOKEN"'));
  assert.ok(config.includes('store_id = "a1df6b906c6e4c1da6e7687330ea0f9c"'));
  for (const bucket of ["otya-core-backups", "otya-auth-backups", "otyapoint-backups"]) {
    assert.ok(config.includes(`bucket_name = "${bucket}"`));
  }
  assert.ok(config.includes('class_name = "OtyaD1BackupWorkflow"'));
  const activeConfigLines = config.split("\n").filter(line => !line.trim().startsWith("#"));
  assert.equal(activeConfigLines.filter(line => line.trim().startsWith("schedules")).length, 0);
});

test("the GitHub scheduled backup remains a rollback until backend acceptance passes", () => {
  assert.ok(legacyWorkflow.includes("cron: '15 4 * * *'"));
  assert.ok(legacyWorkflow.includes("OTYA_D1_BACKUP_API_TOKEN"));
  assert.ok(config.includes("After the first manual Workflow run is successful"));
});
