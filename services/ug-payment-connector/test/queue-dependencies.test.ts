import test from "node:test";
import assert from "node:assert/strict";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";

test("the dormant queue scaffold resolves its explicit Redis peer without a server", () => {
  assert.equal(typeof Queue, "function");
  assert.equal(typeof Worker, "function");
  assert.equal(typeof Redis, "function");
});
