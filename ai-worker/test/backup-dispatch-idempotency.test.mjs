import test from "node:test";
import assert from "node:assert/strict";
import { dispatchDailyD1Backups } from "../src/backup-dispatch.mjs";

const targets = [
  ["otya-end-db", "oend"],
  ["otya-id-db", "oid"],
  ["o-prod-db", "o"],
  ["opoint-prod-db", "opoint"],
  ["omy-prod-db", "omy"],
  ["omy-play-prod-db", "legacy-omy"],
  ["otya-store-db", "legacy-core"],
  ["otya-auth-db", "legacy-auth"],
];

function successfulStatus(id, databaseName) {
  return {
    status: "complete",
    output: {
      workflowInstance: id,
      dateUtc: "2026-11-24",
      totalDatabases: 1,
      completed: [{
        database: databaseName,
        backupMode: "CLOUDFLARE_D1_TIME_TRAVEL_BOOKMARK",
        objectKey: "time-travel/" + databaseName + "/2026-11-24/bookmark-" + id + ".json",
      }],
      failures: [],
    },
  };
}

function fakeWorkflow({ createdIds = [], statuses = {}, batchResult } = {}) {
  const calls = { batch: null, gets: [], restarts: [] };
  return {
    calls,
    async createBatch(options) {
      calls.batch = options;
      if (batchResult !== undefined) return batchResult;
      const instances = options.instances;
      const created = instances
        .filter(item => createdIds.includes(item.id))
        .map(item => ({ id: item.id, status: "queued" }));
      const errors = instances.flatMap((item, index) => createdIds.includes(item.id)
        ? []
        : [{ index, id: item.id, code: 10405, message: "instance already exists" }]);
      return { created, errors };
    },
    async get(id) {
      calls.gets.push(id);
      if (!(id in statuses)) throw new Error("Workflow instance " + id + " not found");
      return {
        async status() { return statuses[id]; },
        async restart() { calls.restarts.push(id); },
      };
    },
  };
}

test("daily dispatcher uses the current object-form Workers binding API", async () => {
  const createdIds = [
    "o-backup-2026-11-24-oend",
    "o-backup-2026-11-24-oid",
    "o-backup-2026-11-24-o",
    "o-backup-2026-11-24-opoint",
    "o-backup-2026-11-24-omy",
    "o-backup-2026-11-24-legacy-omy",
    "o-backup-2026-11-24-legacy-core",
    "o-backup-2026-11-24-legacy-auth",
  ];
  const workflow = fakeWorkflow({ createdIds });
  const result = await dispatchDailyD1Backups({
    workflow,
    scheduledTime: Date.parse("2026-11-24T04:00:00.000Z"),
    targets,
  });

  assert.deepEqual(workflow.calls.batch, {
    instances: targets.map(([databaseName, key]) => ({
      id: "o-backup-2026-11-24-" + key,
      params: { databaseName },
    })),
  });
  assert.deepEqual(result, {
    dateKey: "2026-11-24",
    requestedCount: 8,
    createdCount: 8,
    alreadyCompleteCount: 0,
    inProgressCount: 0,
    pausedCount: 0,
  });
  assert.deepEqual(workflow.calls.gets, []);
});

test("existing successful completed instances are verified and counted as duplicate skips", async () => {
  const target = [["o-prod-db", "o"]];
  const id = "o-backup-2026-11-24-o";
  const workflow = fakeWorkflow({
    statuses: { [id]: successfulStatus(id, "o-prod-db") },
  });
  const result = await dispatchDailyD1Backups({
    workflow,
    scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
    targets: target,
  });

  assert.equal(result.createdCount, 0);
  assert.equal(result.alreadyCompleteCount, 1);
  assert.deepEqual(workflow.calls.gets, [id]);
});

test("existing active and paused instances are accounted for without duplicate starts", async () => {
  const selected = targets.slice(0, 2);
  const ids = selected.map(([, key]) => "o-backup-2026-11-24-" + key);
  const workflow = fakeWorkflow({
    statuses: {
      [ids[0]]: { status: "running" },
      [ids[1]]: { status: "paused" },
    },
  });
  const result = await dispatchDailyD1Backups({
    workflow,
    scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
    targets: selected,
  });

  assert.equal(result.inProgressCount, 1);
  assert.equal(result.pausedCount, 1);
});

test("completed instance with the wrong database or backup mode fails closed", async () => {
  const id = "o-backup-2026-11-24-o";
  const wrongDatabase = successfulStatus(id, "opoint-prod-db");
  const wrongMode = successfulStatus(id, "o-prod-db");
  wrongMode.output.completed[0].backupMode = "UNKNOWN";
  for (const status of [wrongDatabase, wrongMode]) {
    const workflow = fakeWorkflow({ statuses: { [id]: status } });
    await assert.rejects(dispatchDailyD1Backups({
      workflow,
      scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
      targets: [["o-prod-db", "o"]],
    }), /without a matching successful backup/);
  }
});

test("errored and terminated existing instances are not silently treated as successful", async () => {
  for (const status of ["errored", "terminated"]) {
    const id = "o-backup-2026-11-24-o";
    const workflow = fakeWorkflow({ statuses: { [id]: { status } } });
    await assert.rejects(dispatchDailyD1Backups({
      workflow,
      scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
      targets: [["o-prod-db", "o"]],
    }), new RegExp("is " + status));
  }
});

test("non-duplicate Cloudflare batch errors fail closed", async () => {
  const id = "o-backup-2026-11-24-o";
  const workflow = fakeWorkflow({
    batchResult: {
      created: [],
      errors: [{ index: 0, id, code: 1000, message: "upstream failure" }],
    },
  });
  await assert.rejects(dispatchDailyD1Backups({
    workflow,
    scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
    targets: [["o-prod-db", "o"]],
  }), /code 1000/);
});

test("missing Workflow IDs, invalid createBatch results and malformed targets fail closed", async () => {
  const oneTarget = [["o-prod-db", "o"]];
  await assert.rejects(dispatchDailyD1Backups({
    workflow: fakeWorkflow(),
    scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
    targets: oneTarget,
  }), /not found/);

  await assert.rejects(dispatchDailyD1Backups({
    workflow: fakeWorkflow({ batchResult: { created: [], errors: [] } }),
    scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
    targets: oneTarget,
  }), /did not account for every/);

  await assert.rejects(dispatchDailyD1Backups({
    workflow: fakeWorkflow({ batchResult: { created: [], errors: "invalid" } }),
    scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
    targets: oneTarget,
  }), /invalid result/);

  await assert.rejects(dispatchDailyD1Backups({
    workflow: fakeWorkflow(),
    scheduledTime: "not-a-date",
    targets: oneTarget,
  }), /scheduled time is invalid/);

  await assert.rejects(dispatchDailyD1Backups({
    workflow: fakeWorkflow(),
    scheduledTime: Date.parse("2026-11-24T04:00:00Z"),
    targets: [["o-prod-db", "o"], ["otya-end-db", "o"]],
  }), /duplicate instance IDs/);
});
