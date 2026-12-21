import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTimeTravelManifestKey,
  captureTimeTravelBookmark,
} from "../src/d1-backup-worker/time-travel.mjs";

const target = {
  product: "OEnd",
  name: "otya-end-db",
  id: "8639040c-2365-45ea-9e49-8f6228116471",
};

function fakeDatabase(bookmark = "bookmark-123") {
  const calls = [];
  return {
    calls,
    withSession(consistency) {
      calls.push({ method: "withSession", consistency });
      return {
        prepare(sql) {
          calls.push({ method: "prepare", sql });
          return { run: async () => ({ success: true }) };
        },
        getBookmark() {
          return { bookmark };
        },
      };
    },
  };
}

function fakeBucket({ wrongSize = false, wrongEtag = false } = {}) {
  const objects = new Map();
  return {
    objects,
    async put(key, body, options) {
      const size = new TextEncoder().encode(body).byteLength;
      const object = { size, etag: "etag-123", body, options };
      objects.set(key, object);
      return { size: wrongSize ? size + 1 : size, etag: object.etag };
    },
    async head(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        size: object.size,
        etag: wrongEtag ? "different-etag" : object.etag,
      };
    },
    async get(key, options) {
      const object = objects.get(key);
      if (!object) return null;
      assert.equal(options?.onlyIf?.etagMatches, object.etag);
      return { size: object.size, etag: object.etag, text: async () => object.body };
    },
  };
}

test("bookmark manifest keys are scoped and reject unsafe identifiers", () => {
  assert.equal(
    buildTimeTravelManifestKey("otya-end-db", "2026-11-23", "workflow_123"),
    "time-travel/otya-end-db/2026-11-23/bookmark-workflow_123.json",
  );
  assert.throws(() => buildTimeTravelManifestKey("../db", "2026-11-23", "workflow_123"), /databaseName/);
  assert.throws(() => buildTimeTravelManifestKey("otya-end-db", "23-11-2026", "workflow_123"), /YYYY-MM-DD/);
  assert.throws(() => buildTimeTravelManifestKey("otya-end-db", "2026-11-23", "../workflow"), /instanceId/);
});

test("bookmark capture reads primary, records a Time Travel bookmark and verifies the private R2 manifest", async () => {
  const database = fakeDatabase();
  const bucket = fakeBucket();
  const result = await captureTimeTravelBookmark({
    target,
    database,
    bucket,
    dateUtc: "2026-11-23",
    instanceId: "workflow_123",
    recoveryWindowDays: 7,
  });

  assert.deepEqual(database.calls, [
    { method: "withSession", consistency: "first-primary" },
    { method: "prepare", sql: "SELECT 1 AS backup_checkpoint" },
  ]);
  assert.equal(result.backupMode, "CLOUDFLARE_D1_TIME_TRAVEL_BOOKMARK");
  assert.equal(result.bookmark, "bookmark-123");
  assert.equal(result.restoreCertified, false);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
  assert.ok(result.recoveryExpiresAt);
  const stored = bucket.objects.get(result.objectKey);
  assert.ok(stored);
  const manifest = JSON.parse(stored.body);
  assert.equal(manifest.bookmark, "bookmark-123");
  assert.equal(manifest.recoveryWindowDays, 7);
  assert.equal(manifest.restoreCertified, false);
  assert.match(manifest.restoreCommand, /wrangler d1 time-travel restore otya-end-db --bookmark=bookmark-123/);
  assert.equal(stored.options.httpMetadata.contentType, "application/json; charset=utf-8");
  assert.equal(stored.options.customMetadata.manifestSha256, result.sha256);
});

test("bookmark capture fails closed if D1 returns no bookmark", async () => {
  const database = fakeDatabase(null);
  const bucket = fakeBucket();
  await assert.rejects(
    captureTimeTravelBookmark({
      target,
      database,
      bucket,
      dateUtc: "2026-11-23",
      instanceId: "workflow_123",
    }),
    /did not return a Time Travel bookmark/,
  );
  assert.equal(bucket.objects.size, 0);
});

test("bookmark capture fails if R2 size or ETag read-after-write does not match", async () => {
  for (const options of [{ wrongSize: true }, { wrongEtag: true }]) {
    await assert.rejects(
      captureTimeTravelBookmark({
        target,
        database: fakeDatabase(),
        bucket: fakeBucket(options),
        dateUtc: "2026-11-23",
        instanceId: "workflow_123",
      }),
      options.wrongSize ? /upload size or ETag verification failed/ : /HEAD verification failed/,
    );
  }
});

test("bookmark recovery windows accept the D1 Free and Paid retention limits only", async () => {
  for (const days of [0, 31, 1.5]) {
    await assert.rejects(
      captureTimeTravelBookmark({
        target,
        database: fakeDatabase(),
        bucket: fakeBucket(),
        dateUtc: "2026-11-23",
        instanceId: "workflow_123",
        recoveryWindowDays: days,
      }),
      /recoveryWindowDays/,
    );
  }
});
