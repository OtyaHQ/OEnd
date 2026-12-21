import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { writeVerifiedBackupManifest } from "../src/d1-backup-worker/manifest.mjs";
import { captureTimeTravelBookmark } from "../src/d1-backup-worker/time-travel.mjs";

function memoryBucket(fault) {
  const objects = new Map();
  return {
    objects,
    async put(key, body, options) {
      const obj = { body, size: Buffer.byteLength(body), etag: createHash("sha256").update(body).digest("hex"), customMetadata: options?.customMetadata };
      objects.set(key, obj);
      if (fault === "put-size") return { ...obj, size: obj.size + 1 };
      if (fault === "put-etag") return { ...obj, etag: "" };
      return obj;
    },
    async head(key) {
      const obj = objects.get(key);
      if (fault === "head-missing") return null;
      if (fault === "head-etag") return { ...obj, etag: "changed" };
      if (fault === "head-size") return { ...obj, size: obj.size + 1 };
      return obj;
    },
    async get(key, options) {
      const obj = objects.get(key);
      if (!obj || (options?.onlyIf && options.onlyIf.etagMatches !== obj.etag)) return null;
      if (fault === "get-missing") return null;
      if (fault === "get-no-body") return { ...obj };
      if (fault === "get-etag") return { ...obj, etag: "changed", text: async () => obj.body };
      if (fault === "get-size") return { ...obj, size: obj.size + 1, text: async () => obj.body };
      if (fault === "get-corrupt") return { ...obj, text: async () => obj.body.replace("false", "true ") };
      return { ...obj, text: async () => obj.body };
    },
  };
}

test("manifest verification uses UTF-8 bytes, matching ETags and exact SHA-256", async () => {
  const bucket = memoryBucket();
  const manifest = { name: "Kampala — résumé", restoreCertified: false };
  const result = await writeVerifiedBackupManifest({ bucket, key: "test.json", manifest, customMetadata: { product: "test", manifestSha256: "overridden" } });
  const expected = createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
  assert.equal(result.bytes, Buffer.byteLength(JSON.stringify(manifest)));
  assert.equal(result.sha256, expected);
  assert.equal(bucket.objects.get("test.json").customMetadata.manifestSha256, expected);
  assert.equal(bucket.objects.get("test.json").customMetadata.product, "test");
});

for (const fault of ["put-size", "put-etag", "head-missing", "head-etag", "head-size", "get-missing", "get-no-body", "get-etag", "get-size", "get-corrupt"]) {
  test("manifest verification rejects " + fault, async () => {
    await assert.rejects(writeVerifiedBackupManifest({
      bucket: memoryBucket(fault), key: "test.json", manifest: { restoreCertified: false },
    }), /verification failed/);
  });
}

test("native bookmark capture retains expiry and does not claim restore certification", async () => {
  const bucket = memoryBucket();
  const target = { name: "test-db", product: "test", id: "synthetic" };
  const database = { withSession(mode) {
    assert.equal(mode, "first-primary");
    return {
      prepare(sql) { assert.equal(sql, "SELECT 1 AS backup_checkpoint"); return { run: async () => {} }; },
      getBookmark() { return "synthetic-bookmark"; },
    };
  } };
  const result = await captureTimeTravelBookmark({ target, database, bucket, dateUtc: "2026-11-24", instanceId: "test", recoveryWindowDays: 7 });
  const manifest = JSON.parse(bucket.objects.get(result.objectKey).body);
  assert.equal(manifest.restoreCertified, false);
  assert.equal(result.restoreCertified, false);
  assert.equal(result.bookmark, "synthetic-bookmark");
  assert.equal(Date.parse(manifest.recoveryExpiresAt) - Date.parse(manifest.capturedAt), 7 * 86400000);
  assert.equal(result.sha256, bucket.objects.get(result.objectKey).customMetadata.manifestSha256);
});

test("portable Worker delegates to the same verified manifest writer", () => {
  const worker = readFileSync(new URL("../src/d1-backup-worker/index.mjs", import.meta.url), "utf8");
  assert.match(worker, /const verifiedManifest = await writeVerifiedBackupManifest\(/);
  assert.match(worker, /manifestSha256: verifiedManifest\.sha256/);
});

test("synthetic SQL archive restores into a separate in-memory SQLite database", async () => {
  // This exercises recovery assertions with fictional data only, not D1 or
  // production archives. It cannot certify a production restore.
  const sql = "CREATE TABLE account(id INTEGER PRIMARY KEY); CREATE TABLE item(id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES account(id)); INSERT INTO account VALUES (1), (2); INSERT INTO item VALUES (1, 1), (2, 2), (3, 2);";
  const bucket = memoryBucket();
  const archived = await bucket.put("fixture.sql", sql);
  const manifest = { objectKey: "fixture.sql", bytes: archived.size, r2Etag: archived.etag, restoreCertified: false };
  await writeVerifiedBackupManifest({ bucket, key: "fixture.sql.manifest.json", manifest });
  const archive = await bucket.get(manifest.objectKey);
  assert.equal(archive.size, manifest.bytes);
  assert.equal(archive.etag, manifest.r2Etag);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON;");
    db.exec(await archive.text());
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM account").get().n, 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM item").get().n, 3);
  } finally { db.close(); }
  assert.equal(JSON.parse(bucket.objects.get("fixture.sql.manifest.json").body).restoreCertified, false);
});
