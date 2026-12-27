import test from "node:test";
import assert from "node:assert/strict";
import { consumeExportResponse } from "../src/d1-backup-worker/export-progress.mjs";

test("active response does not call the download handler", async () => {
  assert.deepEqual(await consumeExportResponse({ status: "active" }, "example", () => assert.fail("unexpected download")), { status: "active" });
});

test("completed response consumes one URL immediately and returns only archive metadata", async () => {
  let runs = 0;
  const signedUrl = "https://example.invalid/sql?signature=redacted";
  const result = await consumeExportResponse({ status: "complete", result: { signed_url: signedUrl, filename: "archive.sql" } }, "example", async download => {
    runs++;
    assert.deepEqual(download, { signedUrl, filename: "archive.sql" });
    return { bytes: 123, restoreCertified: false };
  });
  assert.equal(runs, 1);
  assert.deepEqual(result, { status: "complete", archive: { bytes: 123, restoreCertified: false } });
  assert.ok(!JSON.stringify(result).includes(signedUrl));
});

test("failed or malformed terminal response cannot produce a successful archive", async () => {
  const fail = () => assert.fail("unexpected download");
  await assert.rejects(consumeExportResponse({ status: "error" }, "example", fail), /export failed/);
  await assert.rejects(consumeExportResponse({ status: "complete", result: {} }, "example", fail), /completed export URL/);
  await assert.rejects(consumeExportResponse({ status: "complete", result: { signed_url: "https://example.invalid/sql" } }, "example", async () => { throw Error("storage failed"); }), /storage failed/);
});
