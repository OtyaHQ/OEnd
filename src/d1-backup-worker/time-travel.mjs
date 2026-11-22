const DEFAULT_RECOVERY_WINDOW_DAYS = 7;

function normalizeBookmark(value) {
  if (typeof value === "string") return value;
  if (value && typeof value.bookmark === "string") return value.bookmark;
  return "";
}

export function buildTimeTravelManifestKey(databaseName, dateUtc, instanceId) {
  if (typeof databaseName !== "string" || !/^[a-z0-9-]+$/.test(databaseName)) {
    throw new TypeError("databaseName must be a lowercase database identifier");
  }
  if (typeof dateUtc !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateUtc)) {
    throw new TypeError("dateUtc must use YYYY-MM-DD");
  }
  if (typeof instanceId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(instanceId)) {
    throw new TypeError("instanceId must contain only safe identifier characters");
  }
  return "time-travel/" + databaseName + "/" + dateUtc + "/bookmark-" + instanceId + ".json";
}

export async function captureTimeTravelBookmark({
  target,
  database,
  bucket,
  dateUtc,
  instanceId,
  recoveryWindowDays = DEFAULT_RECOVERY_WINDOW_DAYS,
}) {
  if (!database || typeof database.withSession !== "function") {
    throw new Error("D1 binding is unavailable for " + (target?.name || "the requested database") + ".");
  }
  if (!bucket || typeof bucket.put !== "function" || typeof bucket.head !== "function") {
    throw new Error("R2 backup bucket is unavailable for " + (target?.name || "the requested database") + ".");
  }

  const days = Number(recoveryWindowDays);
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    throw new RangeError("recoveryWindowDays must be an integer between 1 and 30");
  }

  const session = database.withSession("first-primary");
  await session.prepare("SELECT 1 AS backup_checkpoint").run();
  const bookmarkValue = session.getBookmark();
  const bookmark = normalizeBookmark(bookmarkValue);
  if (!bookmark) {
    throw new Error("D1 did not return a Time Travel bookmark for " + target.name + ".");
  }

  const capturedAt = new Date().toISOString();
  const expiresAt = new Date(Date.parse(capturedAt) + days * 24 * 60 * 60 * 1000).toISOString();
  const objectKey = buildTimeTravelManifestKey(target.name, dateUtc, instanceId);
  const manifest = {
    schemaVersion: 1,
    backupMode: "CLOUDFLARE_D1_TIME_TRAVEL_BOOKMARK",
    product: target.product,
    databaseName: target.name,
    databaseId: target.id,
    legacyDatabase: target.legacy === true,
    storageVersion: "production",
    capturedAt,
    recoveryWindowDays: days,
    recoveryExpiresAt: expiresAt,
    bookmark,
    restoreCommand: "wrangler d1 time-travel restore " + target.name + " --bookmark=" + bookmark,
    objectKey,
    restoreCertified: false,
    certificationNote: "Bookmark metadata is stored in R2; D1 recovery remains subject to Cloudflare Time Travel retention. An isolated restore rehearsal is still required.",
  };
  const body = JSON.stringify(manifest);
  const bodyBytes = new TextEncoder().encode(body);
  const expectedBytes = bodyBytes.byteLength;
  const manifestSha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bodyBytes)),
    byte => byte.toString(16).padStart(2, "0")).join("");
  const uploaded = await bucket.put(objectKey, body, {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: {
      database: target.name,
      product: target.product,
      backupMode: manifest.backupMode,
      bookmark,
      capturedAt,
      manifestSha256,
    },
  });

  if (!uploaded || uploaded.size !== expectedBytes) {
    throw new Error("Time Travel bookmark manifest upload size check failed for " + target.name + ".");
  }
  const stored = await bucket.head(objectKey);
  if (!stored || stored.size !== expectedBytes || stored.etag !== uploaded.etag) {
    throw new Error("Time Travel bookmark manifest read-after-write verification failed for " + target.name + ".");
  }
  const readBack = await bucket.get(objectKey);
  if (!readBack || typeof readBack.text !== "function") {
    throw new Error("Time Travel bookmark manifest could not be read back for " + target.name + ".");
  }
  const readBackBody = await readBack.text();
  const readBackBytes = new TextEncoder().encode(readBackBody);
  const readBackSha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", readBackBytes)),
    byte => byte.toString(16).padStart(2, "0")).join("");
  if (readBackBody !== body || readBackSha256 !== manifestSha256) {
    throw new Error("Time Travel bookmark manifest SHA-256 read-back verification failed for " + target.name + ".");
  }

  return {
    database: target.name,
    product: target.product,
    backupMode: manifest.backupMode,
    objectKey,
    bytes: expectedBytes,
    etag: stored.etag,
    sha256: manifestSha256,
    bookmark,
    recoveryExpiresAt: expiresAt,
    legacyDatabase: target.legacy === true,
    restoreCertified: false,
  };
}
