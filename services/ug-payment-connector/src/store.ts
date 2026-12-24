import { createHash } from "node:crypto";
import { pool } from "./database.js";
import { encryptJson } from "./crypto.js";

export type OperationKind = "collection" | "sms";
export type OperationProvider = "mtn" | "airtel" | "interswitch" | "africastalking" | "egosms";

export class IdempotencyConflictError extends Error {
  constructor() {
    super("referenceId is already bound to a different operation payload");
    this.name = "IdempotencyConflictError";
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const pairs = Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + stableJson(record[key]));
    return "{" + pairs.join(",") + "}";
  }
  const encoded = JSON.stringify(value);
  return encoded === undefined ? "null" : encoded;
}

export async function createOperation(input: {
  referenceId: string;
  kind: OperationKind;
  provider: OperationProvider;
  amountUgx?: number;
  payload: unknown;
}) {
  if (input.kind !== "collection" && input.kind !== "sms") {
    throw new Error("unsupported_operation_kind");
  }
  const requestHash = createHash("sha256").update(stableJson(input)).digest("hex");
  const encryptedPayload = encryptJson(input.payload);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      "INSERT INTO connector_operations " +
      "(reference_id, operation_kind, provider, currency, amount_ugx, request_hash, encrypted_payload, status) " +
      "VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'accepted') " +
      "ON CONFLICT (reference_id) DO NOTHING " +
      "RETURNING id, reference_id, operation_kind, provider, status, created_at",
      [
        input.referenceId,
        input.kind,
        input.provider,
        input.kind === "sms" ? null : "UGX",
        input.amountUgx ?? null,
        requestHash,
        JSON.stringify(encryptedPayload)
      ]
    );

    if (inserted.rowCount === 0) {
      const existing = await client.query(
        "SELECT id, reference_id, operation_kind, provider, status, request_hash, created_at " +
        "FROM connector_operations WHERE reference_id = $1 FOR UPDATE",
        [input.referenceId]
      );
      const operation = existing.rows[0];
      if (!operation || operation.request_hash !== requestHash) throw new IdempotencyConflictError();
      await client.query("COMMIT");
      return { operation, duplicate: true };
    }

    const operation = inserted.rows[0];
    await client.query(
      "INSERT INTO connector_outbox (event_type, aggregate_id, payload) VALUES ('operation.execute', $1, $2::jsonb)",
      [operation.id, JSON.stringify({ operationId: operation.id })]
    );
    await client.query(
      "INSERT INTO connector_audit_events (reference_id, event_type, outcome, safe_metadata) " +
      "VALUES ($1, 'operation.accepted', 'accepted', $2::jsonb)",
      [input.referenceId, JSON.stringify({ kind: input.kind, provider: input.provider })]
    );
    await client.query("COMMIT");
    return { operation, duplicate: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getOperation(referenceId: string) {
  const result = await pool.query(
    "SELECT reference_id, operation_kind, provider, currency, amount_ugx, status, " +
    "provider_reference, error_code, attempt_count, created_at, updated_at, completed_at " +
    "FROM connector_operations WHERE reference_id = $1",
    [referenceId]
  );
  return result.rows[0] ?? null;
}

export async function storeWebhook(input: {
  provider: string;
  referenceId: string | null;
  payloadHash: string;
  encryptedPayload: unknown;
  authenticationMode: string;
}) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      "INSERT INTO connector_webhook_events " +
      "(provider, reference_id, payload_sha256, encrypted_payload, authentication_mode) " +
      "VALUES ($1, $2, $3, $4::jsonb, $5) " +
      "ON CONFLICT (provider, payload_sha256) DO NOTHING RETURNING id",
      [
        input.provider,
        input.referenceId,
        input.payloadHash,
        JSON.stringify(input.encryptedPayload),
        input.authenticationMode
      ]
    );

    if (inserted.rowCount === 0) {
      const existing = await client.query(
        "SELECT id FROM connector_webhook_events WHERE provider = $1 AND payload_sha256 = $2",
        [input.provider, input.payloadHash]
      );
      await client.query("COMMIT");
      return { id: existing.rows[0]?.id, duplicate: true };
    }

    const id = inserted.rows[0].id;
    await client.query(
      "INSERT INTO connector_outbox (event_type, aggregate_id, payload) VALUES ('webhook.reconcile', $1, $2::jsonb)",
      [id, JSON.stringify({ webhookEventId: id })]
    );
    await client.query("COMMIT");
    return { id, duplicate: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
