import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.mjs";

const token = "preview-test-token-0123456789abcdef012345";
const url = "https://oend-engine-preview.example.workers.dev/_internal/engine/status";

function request(method = "GET", authorization = `Bearer ${token}`, path = "") {
  return new Request(`${url}${path}`, {
    method,
    headers: authorization ? { authorization } : {},
  });
}

function engineBinding({
  health = "ok\nruntime=cloudflare-workers-wasm\n",
  version = "0.1.0",
  fail = false,
} = {}) {
  const calls = [];
  return {
    calls,
    fetch: async (input) => {
      const target = new URL(input);
      calls.push(target.pathname);
      if (fail) return new Response("unavailable", { status: 503 });
      if (target.pathname === "/health") return new Response(health);
      if (target.pathname === "/version") return new Response(version);
      return new Response("not found", { status: 404 });
    },
  };
}

test("does not expose an unauthenticated status endpoint", async () => {
  const engine = engineBinding();
  const response = await worker.fetch(request("GET", ""), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engine,
  });
  assert.equal(response.status, 401);
  assert.deepEqual(engine.calls, []);
});

test("fails closed when the preview secret is missing or too short", async () => {
  const response = await worker.fetch(request(), { ENGINE_PREVIEW_TOKEN: "short" });
  assert.equal(response.status, 503);
});

test("checks the Otya engine through its private service binding", async () => {
  const engine = engineBinding();
  const response = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engine,
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(engine.calls.sort(), ["/health", "/version"]);
  assert.deepEqual(await response.json(), {
    status: "ready",
    integration: "oend-engine-preview",
    engine: {
      status: "ok",
      runtime: "cloudflare-workers-wasm",
      version: "0.1.0",
    },
  });
});

test("does not report ready when the engine host is unavailable", async () => {
  const response = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engineBinding({ fail: true }),
  });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "engine_unhealthy" });
});

test("rejects oversized and malformed engine version responses", async () => {
  const oversized = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engineBinding({ version: "x".repeat(100) }),
  });
  assert.equal(oversized.status, 502);

  const malformed = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engineBinding({ version: "not-a-version" }),
  });
  assert.equal(malformed.status, 502);
});

test("rejects unrelated paths and non-GET methods", async () => {
  const notFound = await worker.fetch(
    request("GET", `Bearer ${token}`, "/other"),
    { ENGINE_PREVIEW_TOKEN: token },
  );
  assert.equal(notFound.status, 404);

  const method = await worker.fetch(request("POST"), { ENGINE_PREVIEW_TOKEN: token });
  assert.equal(method.status, 405);
});
