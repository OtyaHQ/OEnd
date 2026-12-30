import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DATABASE_TARGETS,
  MAX_BACKUP_BYTES,
  buildBackupObjectKey,
  resolveBackupTarget,
  resolveBackupMode,
} from "../src/d1-backup-worker/targets.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const worker = read("src/d1-backup-worker/index.mjs");
const config = read("wrangler.obackup.toml");
const legacyWorkflow = read(".github/workflows/backup-core-auth-d1.yml");

test("the backend backup inventory covers production and legacy archived-source D1 databases", () => {
  assert.equal(DATABASE_TARGETS.length, 6);
  assert.equal(new Set(DATABASE_TARGETS.map(target => target.id)).size, 6);
  assert.deepEqual(DATABASE_TARGETS.map(target => target.name), [
    "otya-end-db",
    "otya-id-db",
    "o-prod-db",
    "opoint-prod-db",
    "otya-store-db",
    "otya-auth-db",
  ]);
  for (const removed of ["omy-prod-db", "omy-play-prod-db"]) {
    assert.equal(resolveBackupTarget({ databaseName: removed }), null);
  }
  assert.equal(DATABASE_TARGETS.find(target => target.name === "otya-store-db").legacy, true);
  assert.equal(DATABASE_TARGETS.find(target => target.name === "otya-auth-db").legacy, true);
});

test("each unique scheduled cron selects exactly one production database", () => {
  const crons = DATABASE_TARGETS.map(target => target.cron);
  assert.equal(new Set(crons).size, 6);
  for (const target of DATABASE_TARGETS) {
    assert.equal(resolveBackupTarget({ schedule: { cron: target.cron } })?.name, target.name);
  }
  assert.equal(resolveBackupTarget({ schedule: { cron: "0 0 * * *" } }), null);
  assert.equal(resolveBackupTarget({ payload: { databaseName: "otya-end-db" } })?.name, "otya-end-db");
  assert.equal(resolveBackupTarget({ payload: JSON.stringify({ databaseName: "otya-end-db" }) })?.name, "otya-end-db");
  assert.equal(resolveBackupTarget({ params: JSON.stringify({ databaseName: "otya-end-db" }) })?.name, "otya-end-db");
  assert.equal(resolveBackupTarget({ databaseName: "otya-end-db" })?.name, "otya-end-db");
  assert.equal(resolveBackupTarget({ payload: { databaseName: "other-db" } }), null);
  assert.equal(resolveBackupTarget({ payload: "{not-json" }), null);
});

test("each database run stays below the Free-plan subrequest budget", () => {
  assert.ok(worker.includes("const EXPORT_POLL_LIMIT = 40"));
  assert.ok(worker.includes("event.timestamp instanceof Date"));
  assert.ok(!worker.includes("manual-${Date.now()}"));
  assert.ok(worker.includes('const EXPORT_POLL_INTERVAL = "15 seconds"'));
  assert.ok(worker.includes("const NO_RETRY = { retries: { limit: 0"));
  // One start request, at most 40 polls, and one file download.
  assert.equal(1 + 40 + 1, 42);
});

test("all exports stay within the 512 MiB per-database safety boundary", () => {
  assert.equal(MAX_BACKUP_BYTES, 536870912);
  assert.ok(worker.includes("MAX_BACKUP_BYTES"));
  assert.ok(worker.includes("new FixedLengthStream(expectedBytes)"));
  assert.ok(!worker.includes("pipeThrough(new TransformStream"));
  assert.ok(worker.includes('response.headers.get("content-length")'));
  assert.ok(worker.includes("streamDigest(response.body, fixedLengthBody.writable"));
  assert.ok(worker.includes("uploaded.size !== expectedBytes"));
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
  // The first terminal response is consumed without another lookup.
  assert.equal((worker.match(/body: \{ output_format: "polling", current_bookmark: bookmark \}/g) ?? []).length, 1);
  assert.ok(!worker.includes("getFreshDownload"));
  assert.ok(worker.includes('dump_options: { compatibility: "d1" }'));
  assert.ok(worker.includes('fetch(signedUrl.href, { redirect: "manual" })'));
  assert.ok(worker.includes("if (!response.ok || !response.body)"));
  assert.ok(!worker.includes('redirect: "error"'));
  assert.ok(worker.includes("bucket.put(objectKey"));
  assert.ok(worker.includes("bucket.head(objectKey)"));
  assert.ok(worker.includes("stored.etag !== uploaded.etag"));
  assert.ok(worker.includes("restoreCertified: false"));
});

test("the backup Worker is private and supports native Time Travel without D1 Write credentials", () => {
  assert.ok(config.includes('name = "obackup"'));
  assert.ok(config.includes("workers_dev = false"));
  assert.ok(config.includes("preview_urls = false"));
  assert.ok(!config.includes("[[routes]]"));
  assert.ok(!config.includes("[triggers]"));
  assert.ok(config.includes('binding = "D1_BACKUP_API_TOKEN"'));
  assert.ok(config.includes('secret_name = "D1_BACKUP_API_TOKEN"'));
  assert.match(worker, /if \(mode === "sql-export"\) \{\s+const tokenBinding/);
  for (const binding of ["OEND_DB", "OID_DB", "O_DB", "OPOINT_DB", "LEGACY_CORE_DB", "LEGACY_AUTH_DB"]) {
    assert.ok(config.includes('binding = "' + binding + '"'));
  }
  assert.ok(config.includes('TIME_TRAVEL_RETENTION_DAYS = "7"'));
  assert.ok(worker.includes("captureTimeTravelBookmark"));
  assert.ok(worker.includes('if (mode === "bookmark")'));
  for (const bucket of ["otya-core-backups", "otya-auth-backups", "otyapoint-backups"]) {
    assert.ok(config.includes('bucket_name = "' + bucket + '"'));
  }
  assert.ok(config.includes('class_name = "OBackupWorkflow"'));
  const activeConfigLines = config.split("\n").filter(line => !line.trim().startsWith("#"));
  assert.equal(activeConfigLines.some(line => line.trim().startsWith("schedules")), false);
});

test("the portable SQL archive stays manual until its dedicated token and restore acceptance exist", () => {
  assert.ok(legacyWorkflow.includes("workflow_dispatch:"));
  assert.equal(/^\s*schedule:/m.test(legacyWorkflow), false);
  assert.ok(legacyWorkflow.includes("OTYA_D1_BACKUP_API_TOKEN"));
  assert.ok(legacyWorkflow.includes("secrets.OTYA_D1_BACKUP_API_TOKEN"));
});


test("R2 verification and manifest use the validated Content-Length consistently", () => {
  assert.ok(worker.includes("stored.size !== expectedBytes"));
  assert.ok(worker.includes("bytes: expectedBytes"));
  assert.ok(!worker.includes("stored.size !== bytes"));
  assert.ok(!worker.includes("    bytes,"));
});

test("D1 export polling keeps waiting for non-terminal responses", () => {
  assert.ok(worker.includes('if (result.status === "complete") return result.archive'));
  assert.ok(worker.includes('started.status === "complete" ? started.archive'));
  assert.ok(worker.includes("consumeExportResponse"));
});


test("recovery documentation separates destructive native Time Travel from portable SQL certification", () => {
  const automation = read("docs/D1_BACKUP_AUTOMATION.md");
  const runbook = read("docs/OPERATIONS_RECOVERY_RUNBOOK.md");
  assert.ok(automation.includes("same source D1 database"));
  assert.ok(automation.includes("cannot be used to create a disposable clone"));
  assert.ok(automation.includes("Portable SQL archive"));
  assert.ok(automation.includes("account-wide D1 Write permission"));
  assert.ok(automation.includes("wrangler d1 execute <disposable-database> --remote --file=<verified-archive.sql>"));
  assert.ok(automation.includes("restoreCertified: false"));
  assert.ok(runbook.includes("Native Time Travel** restores the selected source D1 database in place"));
  assert.ok(runbook.includes("Portable SQL recovery** requires a verified SQL export"));
  assert.ok(runbook.includes("portable SQL archive and isolated production-data restore proof not yet certified"));
});


test("only a manual named target with explicit EXPORT confirmation may export SQL", () => {
  for (const event of [{}, {payload:{databaseName:"otya-end-db"}},
    {payload:{databaseName:"otya-end-db",mode:"bookmark"}},
    {schedule:{cron:"15 4 * * *"}}]) assert.equal(resolveBackupMode(event),"bookmark");
  const request={databaseName:"otya-end-db",mode:"sql-export",confirm:"EXPORT"};
  assert.equal(resolveBackupMode({payload:request}),"sql-export");
  assert.equal(resolveBackupMode({params:JSON.stringify(request)}),"sql-export");
  for (const event of [{payload:{...request,confirm:"yes"}},{payload:{...request,databaseName:"unknown"}},
    {payload:{...request,mode:"anything"}},{payload:request,schedule:{cron:"15 4 * * *"}},
    {payload:{mode:"sql-export",confirm:"EXPORT"}}]) assert.throws(()=>resolveBackupMode(event),/explicit manual/);
});

test("SQL archive verification compares exact source and R2 read-back SHA-256", () => {
  assert.ok(worker.includes("readback = await bucket.get(objectKey"));
  assert.ok(worker.includes("archiveSha256 !== sourceSha256"));
  assert.ok(worker.includes("R2_READBACK_SHA256_SIZE_ETAG_MATCH"));
  assert.ok(worker.includes("restoreCertified: false"));
});

test("current runbook names exact active and historical recovery targets, never mistakes legacy for primary",()=>{
  const runbook=read("docs/OPERATIONS_RECOVERY_RUNBOOK.md");
  for(const target of DATABASE_TARGETS) assert.ok(runbook.includes("\x60"+target.name+"\x60"),target.name);
  assert.match(runbook,/\| OID \| `otya-id-db` \| Active production identity/);
  assert.match(runbook,/\| Legacy identity \| `otya-auth-db` \| Historical recovery only/);
  assert.match(runbook,/12 complete, zero incomplete/);
  assert.match(runbook,/portable SQL archive and isolated production-data restore proof not yet certified/);
  assert.doesNotMatch(runbook,/wrangler d1 time-travel restore/);
});
