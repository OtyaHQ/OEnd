import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.mjs";

const token = "preview-test-token-0123456789abcdef012345";
const url = "https://oend-engine-preview.example.workers.dev/_internal/engine/status";
const defaultManifest = {
  engine: "otya-engine",
  version: "0.1.0",
  application_api_version: 1,
  host: "cloudflare-workers-wasm",
  capabilities: [
    "application.registry",
    "http.capabilities",
    "http.health",
    "http.version",
    "static.assets",
  ],
};

function request(method = "GET", authorization = `Bearer ${token}`, path = "") {
  return new Request(`${url}${path}`, {
    method,
    headers: authorization ? { authorization } : {},
  });
}

function engineBinding({
  health = "ok\nruntime=cloudflare-workers-wasm\n",
  version = "0.1.0",
  manifest = defaultManifest,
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
      if (target.pathname === "/capabilities") {
        if (manifest instanceof Response) return manifest;
        const body = typeof manifest === "string" ? manifest : JSON.stringify(manifest);
        return new Response(body, {
          headers: { "content-type": "application/json" },
        });
      }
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

test("checks health, version and the application API contract through a private binding", async () => {
  const engine = engineBinding();
  const response = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engine,
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(engine.calls.sort(), ["/capabilities", "/health", "/version"]);
  assert.deepEqual(await response.json(), {
    status: "ready",
    integration: "oend-engine-preview",
    engine: {
      status: "ok",
      runtime: "cloudflare-workers-wasm",
      version: "0.1.0",
      applicationApiVersion: 1,
      capabilities: defaultManifest.capabilities,
    },
  });
});

test("does not report ready when the engine host is unavailable", async () => {
  const response = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engineBinding({ fail: true }),
  });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "engine_contract_mismatch" });
});

test("rejects an incompatible application API version", async () => {
  const response = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engineBinding({
      manifest: { ...defaultManifest, application_api_version: 999 },
    }),
  });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "engine_contract_mismatch" });
});

test("rejects a missing required capability and malformed manifests", async () => {
  const missingCapability = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engineBinding({
      manifest: {
        ...defaultManifest,
        capabilities: defaultManifest.capabilities.filter((value) => value !== "application.registry"),
      },
    }),
  });
  assert.equal(missingCapability.status, 502);

  const malformed = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engineBinding({ manifest: "not a manifest" }),
  });
  assert.equal(malformed.status, 502);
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

test("cancels an oversized streamed capability response at the byte limit", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(4096));
    },
    cancel() {
      cancelled = true;
    },
  });
  const oversized = await worker.fetch(request(), {
    ENGINE_PREVIEW_TOKEN: token,
    OTYA_ENGINE: engineBinding({
      manifest: new Response(body, {
        headers: { "content-type": "application/json" },
      }),
    }),
  });

  assert.equal(oversized.status, 502);
  assert.equal(cancelled, true);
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
