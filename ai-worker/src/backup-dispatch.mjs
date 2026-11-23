const ACTIVE_STATUSES = new Set(["queued", "running", "waiting", "waitingForPause"]);
const PAUSED_STATUSES = new Set(["paused"]);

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
  return output.completed[0]?.database === instance.params.databaseName
    && typeof output.completed[0]?.objectKey === "string"
    && output.completed[0].objectKey.length > 0;
}

async function inspectSkippedInstance(workflow, instance) {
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

  // The Workers binding API accepts an array and is idempotent: existing IDs
  // are skipped and excluded from the returned WorkflowInstance array.
  const created = await workflow.createBatch(instances);
  if (!Array.isArray(created)) {
    throw new Error("OBackup createBatch returned an invalid result; refusing to claim dispatch success.");
  }

  const createdIds = new Set();
  for (const instance of created) {
    if (!instance || typeof instance.id !== "string" || !instances.some(requested => requested.id === instance.id)) {
      throw new Error("OBackup createBatch returned an unexpected Workflow instance.");
    }
    if (createdIds.has(instance.id)) throw new Error("OBackup createBatch returned a duplicate Workflow instance.");
    createdIds.add(instance.id);
  }

  const summary = {
    dateKey,
    requestedCount: instances.length,
    createdCount: createdIds.size,
    alreadyCompleteCount: 0,
    inProgressCount: 0,
    pausedCount: 0,
  };

  for (const instance of instances) {
    if (createdIds.has(instance.id)) continue;
    const outcome = await inspectSkippedInstance(workflow, instance);
    summary[outcome + "Count"] += 1;
  }

  return summary;
}
