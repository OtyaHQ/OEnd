export const MAX_BACKUP_BYTES = 512 * 1024 * 1024;

// Each scheduled Workflow instance handles exactly one database. Spacing the
// starts avoids overlapping export locks and stays below Free-plan per-run
// subrequest limits.
export const DATABASE_TARGETS = Object.freeze([
  Object.freeze({
    product: "OEnd",
    name: "otya-end-db",
    databaseBinding: "OEND_DB",
    id: "8639040c-2365-45ea-9e49-8f6228116471",
    bucketBinding: "CORE_BACKUPS",
    cron: "15 4 * * *",
  }),
  Object.freeze({
    product: "OID",
    name: "otya-id-db",
    databaseBinding: "OID_DB",
    id: "0501d1c1-7f7f-4760-9486-b594bae6436f",
    bucketBinding: "AUTH_BACKUPS",
    cron: "25 4 * * *",
  }),
  Object.freeze({
    product: "O",
    name: "o-prod-db",
    databaseBinding: "O_DB",
    id: "92d2af72-bb6e-401c-8240-61a0a224ee64",
    bucketBinding: "CORE_BACKUPS",
    cron: "35 4 * * *",
  }),
  Object.freeze({
    product: "Opoint",
    name: "opoint-prod-db",
    databaseBinding: "OPOINT_DB",
    id: "06ded416-1ae9-4f28-b50a-d408317ad60c",
    bucketBinding: "OPOINT_BACKUPS",
    cron: "45 4 * * *",
  }),
  // Legacy identity/core audit data remains covered until separately reconciled.
  Object.freeze({
    product: "Legacy Otya Core",
    name: "otya-store-db",
    databaseBinding: "LEGACY_CORE_DB",
    id: "ab157fc6-2cbb-4d46-9789-2e4392e16aea",
    bucketBinding: "CORE_BACKUPS",
    legacy: true,
    cron: "5 5 * * *",
  }),
  Object.freeze({
    product: "Legacy Otya Auth",
    name: "otya-auth-db",
    databaseBinding: "LEGACY_AUTH_DB",
    id: "b05595f6-260a-4720-acca-4f8b13f5c43e",
    bucketBinding: "AUTH_BACKUPS",
    legacy: true,
    cron: "15 5 * * *",
  }),
]);

function parseWorkflowPayload(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value !== "string" || value.length === 0) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function resolveBackupMode(event) {
  const payload = parseWorkflowPayload(event?.payload)
    ?? parseWorkflowPayload(event?.params)
    ?? (event && typeof event === "object" ? event : null);
  const mode = payload?.mode;
  if (mode === undefined || mode === "bookmark") return "bookmark";
  if (mode !== "sql-export" || event?.schedule || payload?.confirm !== "EXPORT"
      || typeof payload?.databaseName !== "string"
      || !DATABASE_TARGETS.some(target => target.name === payload.databaseName)) {
    throw new Error("SQL export requires an explicit manual database target and EXPORT confirmation.");
  }
  return "sql-export";
}

export function resolveBackupTarget(event) {
  // Cloudflare Workflow API triggers can expose params/payload as JSON text,
  // while other trigger paths provide an already-parsed payload object.
  // Accept both shapes and the direct form used by manual runners, but retain
  // the exact target allowlist and schedule matching.
  const payload = parseWorkflowPayload(event?.payload)
    ?? parseWorkflowPayload(event?.params)
    ?? (event && typeof event === "object" ? event : null);
  const requestedName = payload?.databaseName;
  if (typeof requestedName === "string" && requestedName.length > 0) {
    return DATABASE_TARGETS.find(target => target.name === requestedName) ?? null;
  }

  const scheduledCron = event?.schedule?.cron;
  if (typeof scheduledCron === "string") {
    return DATABASE_TARGETS.find(target => target.cron === scheduledCron) ?? null;
  }

  return null;
}

export function buildBackupObjectKey(databaseName, dateUtc, instanceId) {
  if (typeof databaseName !== "string" || !/^[a-z0-9-]+$/.test(databaseName)) {
    throw new TypeError("databaseName must be a lowercase database identifier");
  }
  if (typeof dateUtc !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateUtc)) {
    throw new TypeError("dateUtc must use YYYY-MM-DD");
  }
  if (typeof instanceId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(instanceId)) {
    throw new TypeError("instanceId must contain only safe identifier characters");
  }
  return `d1/${databaseName}/${dateUtc}/backup-${instanceId}.sql`;
}

