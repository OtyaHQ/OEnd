import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handlePublicMcpRequest } from "../src/lib/mcp-public.mjs";

const CURRENT = "2026-07-28";
const LEGACY = "2025-11-25";

function makeEnv(overrides = {}) {
  return {
    MCP_PUBLIC_ENABLED: "true",
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    AUTH: {
      fetch: async () => new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    },
    AI_SUPPORT: {
      fetch: async () => new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    },
    ...overrides,
  };
}

function modernRequest(method, params = {}, options = {}) {
  const requestParams = {
    ...params,
    _meta: {
      "io.modelcontextprotocol/protocolVersion": CURRENT,
      "io.modelcontextprotocol/clientCapabilities": {},
    },
  };
  const headers = new Headers({
    "Content-Type": "application/json",
    "Accept": "application/json",
    "MCP-Protocol-Version": CURRENT,
    "Mcp-Method": method,
    "CF-Connecting-IP": "203.0.113.10",
  });
  if (method === "tools/call" && typeof params.name === "string") {
    headers.set("Mcp-Name", params.name);
  }
  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) headers.set(key, value);
  }
  return new Request("https://api.otya.site/mcp", {
    method: options.method || "POST",
    headers,
    body: options.body === undefined
      ? JSON.stringify({ jsonrpc: "2.0", id: options.id ?? 1, method, params: requestParams })
      : options.body,
  });
}

async function responseJson(response) {
  return response.json();
}

test("MCP endpoint remains disabled unless explicitly enabled", async () => {
  const response = await handlePublicMcpRequest(
    modernRequest("server/discover"),
    makeEnv({ MCP_PUBLIC_ENABLED: "false" }),
  );
  assert.equal(response.status, 404);
});

test("current MCP server/discover advertises stateless supported versions and tools only", async () => {
  const response = await handlePublicMcpRequest(modernRequest("server/discover"), makeEnv());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("MCP-Protocol-Version"), CURRENT);
  const body = await responseJson(response);
  assert.equal(body.result.resultType, "complete");
  assert.deepEqual(body.result.supportedVersions, [CURRENT, LEGACY]);
  assert.deepEqual(body.result.capabilities, { tools: {} });
  assert.equal(body.result.cacheScope, "public");
  assert.equal(body.result._meta["io.modelcontextprotocol/serverInfo"].name, "otya-ecosystem-mcp");
  assert.match(body.result.instructions, /read-only/);
});

test("tools/list returns only the public read-only tool catalogue", async () => {
  const response = await handlePublicMcpRequest(modernRequest("tools/list"), makeEnv());
  const body = await responseJson(response);
  assert.equal(response.status, 200);
  assert.equal(body.result.resultType, "complete");
  assert.equal(body.result.cacheScope, "public");
  assert.deepEqual(body.result.tools.map(tool => tool.name), [
    "otya_public_catalog",
    "otya_public_status",
  ]);
  for (const tool of body.result.tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  assert.doesNotMatch(JSON.stringify(body.result.tools), /execute_command|database_query|admin|send_email|make_payment/i);
});

test("MCP-Method and Mcp-Name must match the JSON-RPC body", async () => {
  const wrongMethod = modernRequest("tools/list", {}, {
    headers: { "Mcp-Method": "tools/call" },
  });
  assert.equal((await handlePublicMcpRequest(wrongMethod, makeEnv())).status, 400);

  const wrongName = modernRequest("tools/call", {
    name: "otya_public_catalog",
    arguments: {},
  }, {
    headers: { "Mcp-Name": "otya_public_status" },
  });
  assert.equal((await handlePublicMcpRequest(wrongName, makeEnv())).status, 400);
});

test("status tool returns only sanitized aggregate states", async () => {
  const response = await handlePublicMcpRequest(modernRequest("tools/call", {
    name: "otya_public_status",
    arguments: {},
  }), makeEnv());
  const body = await responseJson(response);
  assert.equal(response.status, 200);
  assert.equal(body.result.resultType, "complete");
  assert.deepEqual(body.result.structuredContent.components, {
    api: "operational",
    accounts: "operational",
    assistant: "operational",
  });
  assert.equal(body.result.structuredContent.status, "operational");
  assert.ok(body.result.structuredContent.checkedAt);
  assert.doesNotMatch(JSON.stringify(body.result), /database_id|queue_id|secret|token|email|log_line/i);
});

test("catalog tool returns the canonical public product overview", async () => {
  const response = await handlePublicMcpRequest(modernRequest("tools/call", {
    name: "otya_public_catalog",
    arguments: {},
  }), makeEnv());
  const body = await responseJson(response);
  assert.deepEqual(
    body.result.structuredContent.products.map(product => product.name),
    ["OEnd", "OID", "Opoint", "Omy Play", "OHub"],
  );
  assert.equal(body.result.structuredContent.documentationUrl, "https://otya.site/docs/");
  assert.doesNotMatch(JSON.stringify(body.result), /private owner assistant|credential|admin secret/i);
});

test("known tools report invalid arguments as tool-level errors", async () => {
  const response = await handlePublicMcpRequest(modernRequest("tools/call", {
    name: "otya_public_catalog",
    arguments: { unexpected: true },
  }), makeEnv());
  const body = await responseJson(response);
  assert.equal(response.status, 200);
  assert.equal(body.result.isError, true);
  assert.match(body.result.content[0].text, /does not accept parameters/);
});

test("unknown tools and unexpected arguments fail without executing anything", async () => {
  const unknown = await handlePublicMcpRequest(modernRequest("tools/call", {
    name: "run_gcloud_command",
    arguments: { command: "projects list" },
  }), makeEnv());
  assert.equal((await responseJson(unknown)).error.code, -32602);

  const extra = await handlePublicMcpRequest(modernRequest("tools/call", {
    name: "otya_public_catalog",
    arguments: { path: "anything" },
  }), makeEnv());
  const extraBody = await responseJson(extra);
  assert.equal(extra.status, 200);
  assert.equal(extraBody.result.isError, true);
  assert.match(extraBody.result.content[0].text, /does not accept parameters/);
});

test("an untrusted Origin is rejected and configured CORS origins are reflected exactly", async () => {
  const denied = modernRequest("server/discover", {}, {
    headers: { Origin: "https://attacker.example" },
    method: "OPTIONS",
  });
  assert.equal((await handlePublicMcpRequest(denied, makeEnv())).status, 403);

  const allowed = modernRequest("server/discover", {}, {
    headers: { Origin: "https://client.example" },
    method: "OPTIONS",
  });
  const response = await handlePublicMcpRequest(allowed, makeEnv({
    MCP_ALLOWED_ORIGINS: "https://client.example",
  }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://client.example");
  assert.equal(response.headers.get("Vary"), "Origin");
});

test("rate limiter failure is fail-closed", async () => {
  const response = await handlePublicMcpRequest(modernRequest("tools/list"), makeEnv({
    RATE_LIMITER: { limit: async () => ({ success: false }) },
  }));
  assert.equal(response.status, 429);

  const unavailable = await handlePublicMcpRequest(modernRequest("tools/list"), makeEnv({
    RATE_LIMITER: undefined,
  }));
  assert.equal(unavailable.status, 503);
});

test("oversized request bodies are rejected before JSON parsing", async () => {
  const request = modernRequest("tools/list", {}, {
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
      + " ".repeat(65 * 1024),
  });
  const response = await handlePublicMcpRequest(request, makeEnv());
  assert.equal(response.status, 413);
});

test("legacy 2025-11-25 clients can initialize and list stateless tools", async () => {
  const initialize = new Request("https://api.otya.site/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "CF-Connecting-IP": "203.0.113.10",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "init-1",
      method: "initialize",
      params: {
        protocolVersion: LEGACY,
        capabilities: {},
        clientInfo: { name: "test-client", version: "1.0.0" },
      },
    }),
  });
  const initResponse = await handlePublicMcpRequest(initialize, makeEnv());
  const initBody = await responseJson(initResponse);
  assert.equal(initResponse.status, 200);
  assert.equal(initBody.result.protocolVersion, LEGACY);
  assert.equal(initBody.result.serverInfo.name, "otya-ecosystem-mcp");

  const listBody = {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {},
  };
  const list = new Request("https://api.otya.site/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "MCP-Protocol-Version": LEGACY,
      "Mcp-Method": "tools/list",
      "CF-Connecting-IP": "203.0.113.10",
    },
    body: JSON.stringify(listBody),
  });
  const listResponse = await handlePublicMcpRequest(list, makeEnv());
  const listResult = await responseJson(listResponse);
  assert.equal(listResponse.status, 200);
  assert.equal(listResult.result.tools.length, 2);
  assert.equal("resultType" in listResult.result, false);
});

test("the production router keeps MCP on the existing API host and Wrangler keeps it disabled", () => {
  const router = readFileSync(new URL("../src/production-router.mjs", import.meta.url), "utf8");
  const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(router, /handlePublicMcpRequest/);
  assert.match(router, /host === API_HOST && url\.pathname === '\/mcp'/);
  assert.match(wrangler, /MCP_PUBLIC_ENABLED\s*=\s*"false"/);
});
