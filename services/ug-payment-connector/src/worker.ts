import { Queue, Worker } from "bullmq";
import { config } from "./config.js";
import { pool } from "./database.js";

const redisUrl = new URL(config.REDIS_URL);
if (redisUrl.protocol !== "redis:" && redisUrl.protocol !== "rediss:") {
  throw new Error("REDIS_URL must use redis:// or rediss://");
}
const connection = {
  host: redisUrl.hostname,
  port: Number(redisUrl.port || (redisUrl.protocol === "rediss:" ? 6380 : 6379)),
  username: redisUrl.username ? decodeURIComponent(redisUrl.username) : undefined,
  password: redisUrl.password ? decodeURIComponent(redisUrl.password) : undefined,
  db: redisUrl.pathname.length > 1 ? Number(redisUrl.pathname.slice(1)) : 0,
  tls: redisUrl.protocol === "rediss:" ? { rejectUnauthorized: true } : undefined,
  maxRetriesPerRequest: null,
  enableReadyCheck: true
};
const queueName = "otya-ug-connector";
const queue = new Queue(queueName, { connection });

async function dispatchOutbox(): Promise<void> {
  const client = await pool.connect();
  let rows: Array<{ id: string; event_type: string; payload: unknown }> = [];

  try {
    await client.query("BEGIN");
    const claimed = await client.query(
      "SELECT id, event_type, payload FROM connector_outbox " +
      "WHERE dispatched_at IS NULL AND available_at <= now() " +
      "AND (locked_at IS NULL OR locked_at < now() - interval '60 seconds') " +
      "ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED"
    );
    rows = claimed.rows;
    if (rows.length > 0) {
      const ids = rows.map((row) => row.id);
      await client.query(
        "UPDATE connector_outbox SET locked_at = now(), attempt_count = attempt_count + 1 " +
        "WHERE id = ANY($1::bigint[])",
        [ids]
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  for (const row of rows) {
    try {
      await queue.add(row.event_type, row.payload, {
        jobId: "outbox-" + row.id,
        attempts: 5,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: 1000,
        removeOnFail: 5000
      });
      await pool.query(
        "UPDATE connector_outbox SET dispatched_at = now(), locked_at = NULL WHERE id = $1",
        [row.id]
      );
    } catch {
      await pool.query(
        "UPDATE connector_outbox SET locked_at = NULL, available_at = now() + interval '15 seconds', " +
        "last_error_code = 'queue_dispatch_failed' WHERE id = $1",
        [row.id]
      );
    }
  }
}

async function processJob(name: string, payload: Record<string, unknown>): Promise<void> {
  if (name === "operation.execute") {
    const operationId = Number(payload.operationId);
    // The provider adapter registry is empty until an official Uganda integration is accepted.
    await pool.query(
      "UPDATE connector_operations SET status = 'blocked', error_code = 'provider_adapter_not_accepted', " +
      "updated_at = now() WHERE id = $1 AND status IN ('accepted', 'queued')",
      [operationId]
    );
    return;
  }

  if (name === "webhook.reconcile") {
    const webhookEventId = Number(payload.webhookEventId);
    // No callback result is trusted or forwarded until the authenticated status-query adapter exists.
    await pool.query(
      "UPDATE connector_webhook_events SET processing_status = 'blocked_adapter_not_accepted', " +
      "processed_at = now() WHERE id = $1 AND processing_status = 'received'",
      [webhookEventId]
    );
  }
}

const worker = new Worker(
  queueName,
  async (job) => processJob(job.name, job.data as Record<string, unknown>),
  { connection, concurrency: 5 }
);

worker.on("failed", (job, error) => {
  console.error(JSON.stringify({
    event: "connector_job_failed",
    jobId: job?.id,
    errorName: error.name
  }));
});

let stopping = false;
const dispatcher = setInterval(() => {
  if (!stopping) void dispatchOutbox().catch(() => undefined);
}, 2000);

async function shutdown(): Promise<void> {
  stopping = true;
  clearInterval(dispatcher);
  await worker.close();
  await queue.close();
  await pool.end();
}

process.once("SIGINT", () => void shutdown().then(() => process.exit(0)));
process.once("SIGTERM", () => void shutdown().then(() => process.exit(0)));

await dispatchOutbox();
