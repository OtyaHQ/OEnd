const ACTIVE_STATUSES = new Set(["queued", "running", "waiting", "waitingForPause"]);
const PAUSED_STATUSES = new Set(["paused"]);
const DUPLICATE_INSTANCE_ID = 10405;

function parseOutput(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value !== "string") return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isSuccessfulOutput(output, instance) {
  if (!output || output.workflowInstance !== instance.id || output.totalDatabases !== 1) return false;
  if (!Array.isArray(output.completed) || output.completed.length !== 1) return false;
  if (!Array.isArray(output.failures) || output.failures.length !== 0) return false;

  const completed = output.completed[0];
  return completed?.database === instance.params.databaseName
    && ["CLOUDFLARE_D1_TIME_TRAVEL_BOOKMARK", "SQL_EXPORT_TO_R2"].includes(completed?.backupMode)
    && typeof completed?.objectKey === "string"
    && completed.objectKey.length > 0;
}

async function inspectExistingInstance(workflow, instance) {
  const existing = await workflow.get(instance.id);
  const current = await existing.status();

  if (current?.status === "complete") {
    const output = parseOutput(current.output);
    if (!isSuccessfulOutput(output, instance)) {
      throw new Error("Existing OBackup instance " + instance.id + " completed without a matching successful backup for " + instance.params.databaseName + ".");
    }
    return "alreadyComplete";
  }

  if (ACTIVE_STATUSES.has(current?.status)) return "inProgress";
  if (PAUSED_STATUSES.has(current?.status)) return "paused";

  if (current?.status === "errored" || current?.status === "terminated") {
    throw new Error("Existing OBackup instance " + instance.id + " is " + current.status + "; review and restart it explicitly before the next scheduled backup.");
  }

  throw new Error("Existing OBackup instance " + instance.id + " has an unrecognized status; refusing to count it as a successful backup.");
}

export async function dispatchDailyD1Backups({ workflow, scheduledTime, targets }) {
  if (!workflow || typeof workflow.createBatch !== "function" || typeof workflow.get !== "function") {
    throw new Error("OBackup Workflow binding is unavailable or incomplete.");
  }
  if (!Array.isArray(targets) || targets.length < 1 || targets.length > 100) {
    throw new Error("OBackup target list must contain between 1 and 100 targets.");
  }

  const timestamp = typeof scheduledTime === "number" ? scheduledTime : Date.parse(scheduledTime);
  if (!Number.isFinite(timestamp)) throw new Error("OBackup scheduled time is invalid.");
  const dateKey = new Date(timestamp).toISOString().slice(0, 10);
  const instances = targets.map(([databaseName, key]) => ({
    id: "o-backup-" + dateKey + "-" + key,
    params: { databaseName },
  }));

  if (new Set(instances.map(instance => instance.id)).size !== instances.length) {
    throw new Error("OBackup target list produced duplicate instance IDs.");
  }

  // Use the current Workers binding object form. The deprecated array form
  // silently omits duplicate IDs; the object form reports each duplicate as
  // error code 10405 so we can verify the existing backup before counting it.
  const result = await workflow.createBatch({ instances });
  if (!result || !Array.isArray(result.created) || !Array.isArray(result.errors)) {
    throw new Error("OBackup createBatch returned an invalid result; refusing to claim dispatch success.");
  }

  const requestedById = new Map(instances.map((instance, index) => [instance.id, { instance, index }]));
  const createdIds = new Set();
  for (const created of result.created) {
    if (!created || typeof created.id !== "string" || !requestedById.has(created.id)) {
      throw new Error("OBackup createBatch returned an unexpected Workflow instance.");
    }
    if (createdIds.has(created.id)) throw new Error("OBackup createBatch returned a duplicate Workflow instance.");
    createdIds.add(created.id);
  }

  const duplicateErrors = new Map();
  const errorIndexes = new Set();
  for (const error of result.errors) {
    if (!error || !Number.isInteger(error.index) || error.index < 0 || error.index >= instances.length) {
      throw new Error("OBackup createBatch returned an invalid per-instance error index.");
    }
    if (errorIndexes.has(error.index)) throw new Error("OBackup createBatch returned duplicate error indexes.");
    errorIndexes.add(error.index);

    const requested = instances[error.index];
    if (error.id !== requested.id) {
      throw new Error("OBackup createBatch returned an error for an unexpected Workflow instance.");
    }
    if (createdIds.has(error.id)) {
      throw new Error("OBackup createBatch marked the same Workflow instance as both created and failed.");
    }
    if (error.code !== DUPLICATE_INSTANCE_ID) {
      throw new Error("OBackup dispatch failed for " + error.id + " (code " + String(error.code) + "): " + String(error.message || "unknown error"));
    }
    duplicateErrors.set(error.index, requested);
  }

  if (createdIds.size + duplicateErrors.size !== instances.length) {
    throw new Error("OBackup createBatch did not account for every requested Workflow instance.");
  }

  const summary = {
    dateKey,
    requestedCount: instances.length,
    createdCount: createdIds.size,
    alreadyCompleteCount: 0,
    inProgressCount: 0,
    pausedCount: 0,
  };

  for (const instance of duplicateErrors.values()) {
    const outcome = await inspectExistingInstance(workflow, instance);
    summary[outcome + "Count"] += 1;
  }

  return summary;
}
