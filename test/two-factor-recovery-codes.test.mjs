import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = readFileSync(new URL("../auth-worker/src/recovery-codes.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const tempDir = mkdtempSync(join(tmpdir(), "otya-recovery-codes-"));
const modulePath = join(tempDir, "recovery-codes.mjs");
writeFileSync(modulePath, compiled);
const { consumeRecoveryCode, hashRecoveryCode } = await import(pathToFileURL(modulePath).href);

function makeDatabase(initialSnapshot) {
  let currentSnapshot = initialSnapshot;
  const writes = [];
  return {
    writes,
    snapshot: () => currentSnapshot,
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async run() {
          writes.push({ sql: this.sql, values: this.values });
          assert.match(this.sql, /WHERE user_id = \? AND recovery_hashes = \?$/);
          const [nextSnapshot, userId, expectedSnapshot] = this.values;
          assert.equal(userId, "synthetic-user");
          const changed = currentSnapshot === expectedSnapshot;
          if (changed) currentSnapshot = nextSnapshot;
          return { meta: { changes: changed ? 1 : 0 } };
        },
      };
    },
  };
}

test("recovery code is consumed once with a conditional compare-and-swap update", async () => {
  const recoveryCode = "ABCD-EFGH-JKLM";
  const hash = await hashRecoveryCode(recoveryCode);
  const snapshot = JSON.stringify([hash, "another-unused-hash"]);
  const db = makeDatabase(snapshot);
  const row = { user_id: "synthetic-user", recovery_hashes: snapshot };

  const [first, second] = await Promise.all([
    consumeRecoveryCode(db, row, recoveryCode),
    consumeRecoveryCode(db, row, recoveryCode),
  ]);

  assert.equal(Number(first) + Number(second), 1);
  assert.equal(db.writes.length, 2);
  assert.equal(JSON.parse(db.snapshot()).includes(hash), false);
  assert.equal(JSON.parse(db.snapshot()).includes("another-unused-hash"), true);
});

test("a stale recovery-code snapshot cannot overwrite a newer recovery-code list", async () => {
  const recoveryCode = "QRST-UVWX-YZ23";
  const hash = await hashRecoveryCode(recoveryCode);
  const staleSnapshot = JSON.stringify([hash, "other-code"]);
  const currentSnapshot = JSON.stringify(["other-code"]);
  const db = makeDatabase(currentSnapshot);

  const consumed = await consumeRecoveryCode(
    db,
    { user_id: "synthetic-user", recovery_hashes: staleSnapshot },
    recoveryCode,
  );

  assert.equal(consumed, false);
  assert.equal(db.snapshot(), currentSnapshot);
});

test("unknown or malformed recovery-code state fails closed without a database write", async () => {
  const hash = await hashRecoveryCode("ABCD-EFGH-JKLM");
  const snapshot = JSON.stringify([hash]);
  const db = makeDatabase(snapshot);

  assert.equal(
    await consumeRecoveryCode(db, { user_id: "synthetic-user", recovery_hashes: snapshot }, "NOT-A-CODE"),
    false,
  );
  assert.equal(
    await consumeRecoveryCode(db, { user_id: "synthetic-user", recovery_hashes: "not-json" }, "ABCD-EFGH-JKLM"),
    false,
  );
  assert.equal(db.writes.length, 0);
  assert.equal(db.snapshot(), snapshot);
});

after(() => rmSync(tempDir, { recursive: true, force: true }));
