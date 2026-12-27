import { WorkflowEntrypoint } from "cloudflare:workers";
import { captureTimeTravelBookmark } from "./time-travel.mjs";
import { writeVerifiedBackupManifest } from "./manifest.mjs";
import { streamDigest, sha256Stream } from "./sql-integrity.mjs";
import {
  MAX_BACKUP_BYTES,
  buildBackupObjectKey,
  resolveBackupTarget,
  resolveBackupMode,
} from "./targets.mjs";

// 40 polling requests + start + completed-result lookup + SQL download =
// at most 43 external subrequests for one database backup on Workers Free.
const EXPORT_POLL_LIMIT = 40;
const EXPORT_POLL_INTERVAL = "15 seconds";
const NO_RETRY = { retries: { limit: 0, delay: "1 second", backoff: "constant" } };

function exportEndpoint(accountId, databaseId) {
  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/export`;
}

async function postExport({ endpoint, apiToken, body, databaseName }) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`D1 export returned an invalid response for ${databaseName} (HTTP ${response.status}).`);
  }

  if (!response.ok || payload?.success !== true || !payload?.result) {
    const codes = Array.isArray(payload?.errors)
      ? payload.errors.map(error => String(error?.code ?? "unknown")).join(",")
      : "unknown";
    throw new Error(`D1 export request failed for ${databaseName} (HTTP ${response.status}; codes ${codes}).`);
  }

  const result = payload.result;
  if (result.status === "error" || result.error) {
    throw new Error(`D1 export failed for ${databaseName}; Cloudflare reported an export error.`);
  }
  return result;
}

async function waitForExport({ endpoint, apiToken, bookmark, databaseName, step }) {
  for (let attempt = 1; attempt <= EXPORT_POLL_LIMIT; attempt += 1) {
    const result = await step.do(`poll ${databaseName} export ${attempt}`, NO_RETRY, async () => {
      const payload = await postExport({
        endpoint,
        apiToken,
        databaseName,
        body: { output_format: "polling", current_bookmark: bookmark },
      });

      if (payload.status === "complete") return { status: "complete" };
      // Cloudflare documents complete/error as terminal states. Treat any
      // non-terminal response as still active, matching Wrangler polling behavior.
      return { status: "active" };
    });

    if (result.status === "complete") return;
    if (attempt < EXPORT_POLL_LIMIT) {
      await step.sleep(`wait ${databaseName} export ${attempt}`, EXPORT_POLL_INTERVAL);
    }
  }

  throw new Error(`D1 export did not complete within the polling window for ${databaseName}.`);
}

async function getFreshDownload({ endpoint, apiToken, bookmark, databaseName }) {
  const result = await postExport({
    endpoint,
    apiToken,
    databaseName,
    body: { output_format: "polling", current_bookmark: bookmark },
  });

  if (result.status !== "complete" || typeof result.result?.signed_url !== "string") {
    throw new Error(`Cloudflare did not return a completed export URL for ${databaseName}.`);
  }

  return {
    signedUrl: result.result.signed_url,
    filename: typeof result.result.filename === "string" ? result.result.filename : `${databaseName}.sql`,
  };
}

async function uploadAndVerify({ target, bucket, endpoint, apiToken, bookmark, dateUtc, instanceId }) {
  // Fetch the signed URL immediately before downloading so its one-hour
  // validity window is not consumed while the export is still polling.
  const download = await getFreshDownload({
    endpoint,
    apiToken,
    bookmark,
    databaseName: target.name,
  });

  const signedUrl = new URL(download.signedUrl);
  if (signedUrl.protocol !== "https:" || signedUrl.username || signedUrl.password) {
    throw new Error("D1 export returned an invalid download location.");
  }
  const response = await fetch(signedUrl, { redirect: "error" });
  if (!response.ok || !response.body) {
    throw new Error(`D1 export download failed for ${target.name} (HTTP ${response.status}).`);
  }

  const contentLength = response.headers.get("content-length") || "";
  if (!/^\d+$/.test(contentLength)) {
    throw new Error(`D1 export omitted a valid Content-Length for ${target.name}; refusing an unbounded R2 stream.`);
  }

  const expectedBytes = Number(contentLength);
  if (!Number.isSafeInteger(expectedBytes) || expectedBytes < 1 || expectedBytes > MAX_BACKUP_BYTES) {
    throw new Error(`D1 export has an invalid or oversized Content-Length for ${target.name}.`);
  }

  // FixedLengthStream enforces the declared byte count itself and lets
  // the source stream pass through without buffering or per-chunk transforms.
  const fixedLengthBody = new FixedLengthStream(expectedBytes);
  const objectKey = buildBackupObjectKey(target.name, dateUtc, instanceId);
  const uploadPromise = bucket.put(objectKey, fixedLengthBody.readable, {
    httpMetadata: { contentType: "application/sql" },
    customMetadata: {
      database: target.name,
      product: target.product,
      bookmark,
      workflowInstance: instanceId,
    },
  });
  const streamPromise = streamDigest(response.body, fixedLengthBody.writable, new crypto.DigestStream("SHA-256"));
  const [uploaded, sourceSha256] = await Promise.all([uploadPromise, streamPromise]);

  if (!uploaded || uploaded.size !== expectedBytes) {
    throw new Error(`D1 backup upload size check failed for ${target.name}.`);
  }

  const stored = await bucket.head(objectKey);
  if (!stored || stored.size !== expectedBytes || stored.etag !== uploaded.etag) {
    throw new Error(`D1 backup R2 read-after-write verification failed for ${target.name}.`);
  }

  const readback = await bucket.get(objectKey, { onlyIf: { etagMatches: stored.etag } });
  if (!readback?.body || readback.size !== expectedBytes || readback.etag !== stored.etag) {
    throw new Error(`D1 backup read-back precondition failed for ${target.name}.`);
  }
  const archiveSha256 = await sha256Stream(readback.body, new crypto.DigestStream("SHA-256"));
  if (archiveSha256 !== sourceSha256) throw new Error(`D1 backup SHA-256 mismatch for ${target.name}.`);

  const manifest = {
    schemaVersion: 2,
    product: target.product,
    databaseName: target.name,
    databaseId: target.id,
    legacyDatabase: target.legacy === true,
    dateUtc,
    createdAt: new Date().toISOString(),
    workflowInstance: instanceId,
    exportBookmark: bookmark,
    sourceFilename: download.filename,
    objectKey,
    bytes: expectedBytes,
    r2Etag: stored.etag,
    archiveSha256,
    verification: "R2_READBACK_SHA256_SIZE_ETAG_MATCH",
    restoreCertified: false,
  };

  const verifiedManifest = await writeVerifiedBackupManifest({
    bucket,
    key: `${objectKey}.manifest.json`,
    manifest,
    customMetadata: { database: target.name, product: target.product },
  });

  return {
    database: target.name,
    product: target.product,
    objectKey,
    bytes: expectedBytes,
    etag: stored.etag,
    manifestSha256: verifiedManifest.sha256,
    archiveSha256,
    legacyDatabase: target.legacy === true,
    restoreCertified: false,
  };
}

export class OBackupWorkflow extends WorkflowEntrypoint {
  async run(event, step) {
    const accountId = this.env.CLOUDFLARE_ACCOUNT_ID;
    const mode = resolveBackupMode(event);
    let apiToken = null;
    // Scheduled and default/manual bookmark captures never read the export
    // credential, even when the binding is installed or expires.
    if (mode === "sql-export") {
      const tokenBinding = this.env.D1_BACKUP_API_TOKEN;
      if (!tokenBinding || typeof tokenBinding.get !== "function") {
        throw new Error("Dedicated D1_BACKUP_API_TOKEN binding is required for confirmed SQL export.");
      }
      apiToken = await tokenBinding.get();
      if (typeof apiToken !== "string" || !apiToken.trim()) {
        throw new Error("D1_BACKUP_API_TOKEN is bound but no active token is available.");
      }
    }

    if (apiToken && (typeof accountId !== "string" || !accountId.trim())) {
      throw new Error("CLOUDFLARE_ACCOUNT_ID is not configured for D1 SQL export.");
    }

    const target = resolveBackupTarget(event);
    if (!target) {
      throw new Error("Backup Workflow must be triggered by a configured database schedule or a valid databaseName parameter.");
    }

    const scheduledTime = event.schedule?.scheduledTime;
    const parsedScheduleTime = typeof scheduledTime === "number"
      ? scheduledTime
      : typeof scheduledTime === "string"
        ? Date.parse(scheduledTime)
        : Number.NaN;
    const eventTimestamp = event.timestamp instanceof Date
      ? event.timestamp.getTime()
      : typeof event.timestamp === "string"
        ? Date.parse(event.timestamp)
        : Number.NaN;
    const runTimestamp = Number.isFinite(parsedScheduleTime) ? parsedScheduleTime : eventTimestamp;
    if (!Number.isFinite(runTimestamp)) {
      throw new Error("Workflow event timestamp is missing or invalid.");
    }
    const dateUtc = new Date(runTimestamp).toISOString().slice(0, 10);
    const instanceId = typeof event.instanceId === "string" ? event.instanceId : "";
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(instanceId)) {
      throw new Error("Workflow instance ID is missing or invalid.");
    }

    const completed = [];
    const failures = [];

    try {
      const bucket = this.env[target.bucketBinding];
      if (!bucket || typeof bucket.put !== "function" || typeof bucket.head !== "function") {
        throw new Error("Backup bucket binding " + target.bucketBinding + " is unavailable.");
      }

      if (mode === "bookmark") {
        const database = this.env[target.databaseBinding];
        const retentionDays = Number(this.env.TIME_TRAVEL_RETENTION_DAYS || 7);
        const stepName = "capture Time Travel bookmark " + target.name;
        const result = await step.do(stepName, NO_RETRY, () =>
          captureTimeTravelBookmark({
            target,
            database,
            bucket,
            dateUtc,
            instanceId,
            recoveryWindowDays: retentionDays,
          }),
        );
        completed.push(result);
      } else {
        const endpoint = exportEndpoint(accountId.trim(), target.id);
        const started = await step.do("start export " + target.name, NO_RETRY, async () => {
          const result = await postExport({
            endpoint,
            apiToken,
            databaseName: target.name,
            body: {
              output_format: "polling",
              dump_options: { compatibility: "d1" },
            },
          });
          if (typeof result.at_bookmark !== "string" || !result.at_bookmark) {
            throw new Error("D1 export did not return a bookmark for " + target.name + ".");
          }
          return { bookmark: result.at_bookmark };
        });

        await waitForExport({
          endpoint,
          apiToken,
          bookmark: started.bookmark,
          databaseName: target.name,
          step,
        });

        const result = await step.do("store and verify " + target.name, NO_RETRY, () =>
          uploadAndVerify({
            target,
            bucket,
            endpoint,
            apiToken,
            bookmark: started.bookmark,
            dateUtc,
            instanceId,
          }),
        );
        completed.push({ ...result, backupMode: "SQL_EXPORT_TO_R2" });
      }
    } catch (error) {
      failures.push({
        database: target.name,
        error: error instanceof Error ? error.message : "Unknown backup error.",
      });
      console.error(JSON.stringify({
        event: "obackup_failed",
        database: target.name,
        workflowInstance: instanceId,
      }));
    }

    const summary = {
      workflowInstance: instanceId,
      dateUtc,
      totalDatabases: 1,
      backupMode: completed[0]?.backupMode ?? (apiToken ? "SQL_EXPORT_TO_R2" : "CLOUDFLARE_D1_TIME_TRAVEL_BOOKMARK"),
      completed,
      failures,
    };

    if (failures.length > 0) {
      console.error(JSON.stringify({
        event: "obackup_partial_failure",
        workflowInstance: instanceId,
        completedCount: completed.length,
        failedCount: failures.length,
      }));
      throw new Error("D1 backup failed for " + target.name + ".");
    }

    console.log(JSON.stringify({
      event: "obackup_completed",
      workflowInstance: instanceId,
      backupMode: summary.backupMode,
      databaseCount: completed.length,
      totalBytes: completed.reduce((total, item) => total + item.bytes, 0),
    }));

    return summary;
  }
}

export default {
  async fetch() {
    return new Response("Not Found", { status: 404 });
  },
};


