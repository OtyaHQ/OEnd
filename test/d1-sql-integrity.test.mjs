import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { streamDigest, sha256Stream } from "../src/d1-backup-worker/sql-integrity.mjs";

function source(chunks) {
  return new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(Buffer.from(chunk)); c.close(); } });
}
function digest() {
  const hash = createHash("sha256");
  let resolve, reject;
  const result = new Promise((a,b)=>{resolve=a; reject=b;});
  const stream = new WritableStream({
    write(chunk) { hash.update(chunk); },
    close() { resolve(hash.digest()); },
    abort(error) { reject(error); }
  });
  stream.digest=result;
  return stream;
}
test("source SHA-256 matches stored bytes with chunked input and backpressure", async () => {
  const parts=["CREATE TABLE fixture (id INTEGER);","\nINSERT INTO fixture VALUES (1);"];
  const received=[];
  const output=new WritableStream({ async write(value) { await new Promise(r=>setTimeout(r,1)); received.push(Buffer.from(value)); } });
  const checksum=await streamDigest(source(parts), output, digest());
  assert.equal(Buffer.concat(received).toString(), parts.join(""));
  assert.equal(checksum, createHash("sha256").update(parts.join("")).digest("hex"));
  assert.equal(await sha256Stream(source(received), digest()), checksum);
  assert.notEqual(await sha256Stream(source(["changed"]), digest()), checksum);
});
test("failed destination does not yield a successful digest", async () => {
  const output=new WritableStream({write(){throw new Error("storage failed");}});
  await assert.rejects(streamDigest(source(["test"]), output,digest()), /storage failed/);
});
