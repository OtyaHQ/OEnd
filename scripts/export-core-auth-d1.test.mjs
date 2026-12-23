import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportDatabases, DATABASE_TARGETS } from "./export-core-auth-d1.mjs";

const sql = "CREATE TABLE example (id INTEGER PRIMARY KEY);\n";
const accountId = "6c76d2a9e5f95d5f9b393e97374d9afb";
const apiToken = "secret-test-token";

async function withTempDir(fn) {
  const dir = await mkdtemp(join(tmpdir(), "otya-core-auth-export-"));
  try { await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

test("exports current and retained legacy Otya databases using remote Wrangler D1", async () => {
  await withTempDir(async backupDir => {
    const calls = [];
    const result = await exportDatabases({
      accountId, apiToken, backupDir,
      runWrangler: async (command, args, options) => {
        calls.push({ command, args, options });
        const output = args[args.indexOf("--output") + 1];
        await writeFile(output, sql, { flag: "wx" });
      },
    });
    assert.equal(result.length, 8);
    assert.deepEqual(result.map(x => x.key), ["end", "oid", "ai", "legacy_core", "legacy_auth", "legacy_omy", "opoint", "omy"]);
    assert.deepEqual(result.map(x => x.database), ["otya-end-db", "otya-id-db", "o-prod-db", "otya-store-db", "otya-auth-db", "omy-play-prod-db", "opoint-prod-db", "omy-prod-db"]);
    assert.deepEqual(result.map(x => x.bucket), ["otya-core-backups", "otya-auth-backups", "otya-core-backups", "otya-core-backups", "otya-auth-backups", "otya-core-backups", "otyapoint-backups", "otya-core-backups"]);
    assert.equal(result[0].bytes, Buffer.byteLength(sql));
    assert.equal(await readFile(result[1].filePath, "utf8"), sql);
    assert.equal(calls.length, 8);
    assert.equal(calls[0].command, "npx");
    assert.ok(calls[0].args.includes("d1"));
    assert.ok(calls[0].args.includes("export"));
    assert.ok(calls[0].args.includes("--remote"));
    assert.equal(calls[0].options.env.CLOUDFLARE_API_TOKEN, apiToken);
    assert.equal(calls[0].args.includes(apiToken), false);
    assert.equal(calls[0].args[4], "otya-end-db");
    assert.equal(calls[0].args[calls[0].args.indexOf("--config") + 1], "wrangler.obackup.toml");
    assert.equal(calls[1].args[4], "otya-id-db");
    assert.equal(calls[1].args[calls[1].args.indexOf("--config") + 1], "wrangler.obackup.toml");
    assert.equal(calls[2].args[4], "o-prod-db");
    assert.equal(calls[2].args[calls[2].args.indexOf("--config") + 1], "wrangler.obackup.toml");
    assert.equal(calls[3].args[4], "otya-store-db");
    assert.equal(calls[4].args[4], "otya-auth-db");
    assert.equal(calls[5].args[4], "omy-play-prod-db");
    for (const call of calls.slice(3)) {
      assert.equal(call.args[call.args.indexOf("--config") + 1], "wrangler.obackup.toml");
    }
  });
});

test("refuses to export without protected Cloudflare credentials", async () => {
  await withTempDir(async backupDir => {
    await assert.rejects(exportDatabases({
      accountId: "", apiToken, backupDir,
      runWrangler: async () => { throw new Error("must not execute"); },
    }), /CLOUDFLARE_ACCOUNT_ID/);
  });
});

test("fails if Wrangler returns success without writing an export file", async () => {
  await withTempDir(async backupDir => {
    await assert.rejects(exportDatabases({
      accountId, apiToken, backupDir,
      runWrangler: async () => {},
    }), /ENOENT|no such file/i);
  });
});

test("rejects oversized exports and removes the unsafe temporary file", async () => {
  await withTempDir(async backupDir => {
    const hugeSize = 512 * 1024 * 1024 + 1;
    await assert.rejects(exportDatabases({
      accountId, apiToken, backupDir,
      runWrangler: async (_command, args) => {
        const output = args[args.indexOf("--output") + 1];
        // Sparse file: stat catches the full size; no large RAM allocation.
        const { truncate } = await import("node:fs/promises");
        await writeFile(output, "");
        await truncate(output, hugeSize);
      },
    }), /512 MiB safety limit/);
  });
});

test("database targets remain explicit and point to canonical Cloudflare configs", () => {
  assert.deepEqual(DATABASE_TARGETS.map(x => [x.name, x.config]), [
    ["otya-end-db", "wrangler.obackup.toml"],
    ["otya-id-db", "wrangler.obackup.toml"],
    ["o-prod-db", "wrangler.obackup.toml"],
    ["otya-store-db", "wrangler.obackup.toml"],
    ["otya-auth-db", "wrangler.obackup.toml"],
    ["omy-play-prod-db", "wrangler.obackup.toml"],
    ["opoint-prod-db", "wrangler.obackup.toml"],
    ["omy-prod-db", "wrangler.obackup.toml"],
  ]);
});


test("removes a partial SQL file when Wrangler fails", async () => {
  await withTempDir(async backupDir => {
    let partial;
    await assert.rejects(exportDatabases({
      accountId, apiToken, backupDir,
      runWrangler: async (_command, args) => {
        partial = args[args.indexOf("--output") + 1];
        await writeFile(partial, "partial");
        throw new Error("export failed");
      },
    }), /export failed/);
    await assert.rejects(readFile(partial), /ENOENT/);
  });
});

test("canonical backup configuration and export inventory cover the same unique databases", async () => {
  const config = await readFile(new URL("../wrangler.obackup.toml", import.meta.url), "utf8");
  const names = [...config.matchAll(/^database_name = "([^"]+)"$/gm)].map(match => match[1]);
  assert.equal(new Set(names).size, 8);
  assert.deepEqual([...names].sort(), DATABASE_TARGETS.map(target => target.name).sort());
});
