import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.mjs";

const token = "vpc-probe-test-token-0123456789abcdef0123456789";
const endpoint = "https://otya-provider-egress-probe.example.workers.dev/internal/egress-check";
const traceBody = "fl=20f123\nh=www.cloudflare.com\nip=203.0.113.25\ncolo=KBP\nhttp=h2\n";

function request(method = "GET", authorization = `Bearer ${token}`, path = "") {
  return new Request(`${endpoint}${path}`, {
    method,
    headers: authorization ? { authorization } : {}
  });
}

function environment({ upstream, configuredToken = token } = {}) {
  const calls = [];
  const env = {
    PROBE_TOKEN: configuredToken,
    EGRESS: {
      fetch: async (input, init) => {
        calls.push({ input: String(input), init });
        if (upstream instanceof Error) throw upstream;
        return upstream || new Response(traceBody, {
          status: 200,
          headers: { "content-type": "text/plain; charset=utf-8" }
        });
      }
    }
  };
  return { env, calls };
}

test("rejects missing and incorrect bearer tokens before using the egress binding", async () => {
  const { env, calls } = environment();
  const missing = await worker.fetch(request("GET", ""), env);
  const incorrect = await worker.fetch(request("GET", "Bearer wrong-token"), env);

  assert.equal(missing.status, 401);
  assert.equal(incorrect.status, 401);
  assert.equal(calls.length, 0);
});

test("fails closed when the probe token is missing or too short", async () => {
  const missing = await worker.fetch(request(), {});
  const short = await worker.fetch(request(), environment({ configuredToken: "short" }).env);

  assert.equal(missing.status, 503);
  assert.equal(short.status, 503);
});

test("accepts only the exact route without a query string", async () => {
  const { env, calls } = environment();
  const wrongPath = await worker.fetch(request("GET", `Bearer ${token}`, "/other"), env);
  const withQuery = await worker.fetch(
    new Request(`${endpoint}?target=https://example.com`, {
      headers: { authorization: `Bearer ${token}` }
    }),
    env
  );

  assert.equal(wrongPath.status, 404);
  assert.equal(withQuery.status, 404);
  assert.equal(calls.length, 0);
});

test("rejects non-GET methods without making an outbound request", async () => {
  const { env, calls } = environment();
  const response = await worker.fetch(request("POST"), env);

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET");
  assert.equal(calls.length, 0);
});

test("uses only the fixed Cloudflare trace URL through the VPC binding", async () => {
  const { env, calls } = environment();
  const response = await worker.fetch(request(), env);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.route, "workers-vpc-network");
  assert.equal(body.source_ip, "203.0.113.25");
  assert.equal(body.colo, "KBP");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input, "https://www.cloudflare.com/cdn-cgi/trace");
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(calls[0].init.headers.accept, "text/plain");
  assert.ok(calls[0].init.signal);
  assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
});

test("returns a controlled error when Gateway egress fails", async () => {
  const { env } = environment({ upstream: new Error("network detail must not escape") });
  const response = await worker.fetch(request(), env);

  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "egress_probe_failed" });
});

test("rejects non-success, oversized, malformed and non-text upstream responses", async () => {
  const unavailable = environment({
    upstream: new Response("unavailable", { status: 503, headers: { "content-type": "text/plain" } })
  });
  const oversized = environment({
    upstream: new Response("x".repeat(4096), { headers: { "content-type": "text/plain" } })
  });
  const malformed = environment({
    upstream: new Response("ip=not-an-ip\ncolo=KBP\n", { headers: { "content-type": "text/plain" } })
  });
  const wrongType = environment({
    upstream: new Response("{\"ip\":\"203.0.113.25\"}", {
      headers: { "content-type": "application/json" }
    })
  });

  for (const { env } of [unavailable, oversized, malformed, wrongType]) {
    const response = await worker.fetch(request(), env);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "invalid_probe_response" });
  }
});

test("parses IPv6 source addresses", async () => {
  const { env } = environment({
    upstream: new Response("ip=2606:4700:4700::1111\ncolo=KBP\n", {
      headers: { "content-type": "text/plain" }
    })
  });
  const response = await worker.fetch(request(), env);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.source_ip, "2606:4700:4700::1111");
});

test("does not reflect external response bodies or credentials", async () => {
  const { env } = environment({
    upstream: new Response("secret-body-and-provider-data", {
      headers: { "content-type": "text/plain" }
    })
  });
  const response = await worker.fetch(request(), env);
  const body = await response.text();

  assert.equal(response.status, 502);
  assert.equal(body.includes("secret-body-and-provider-data"), false);
  assert.equal(body.includes(token), false);
});
