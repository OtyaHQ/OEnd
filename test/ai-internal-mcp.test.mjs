import test from "node:test";
import assert from "node:assert/strict";
import { handleAiInternalRequest } from "../src/lib/ai-internal-api.mjs";

const PROTOCOL = "2026-07-28";
const SERVICE_TOKEN = "internal-test-service-token-longer-than-32-characters";

function makeEnv(overrides = {}) {
  return {
    OTYA_AI_CORE_SERVICE_TOKEN: SERVICE_TOKEN,
    MCP_INTERNAL_ENABLED: "true",
    FIREBASE_PROJECT_ID: "otya-player",
    GCP_PROJECT_ID: "otya-hq",
    GCP_PROJECT_NUMBER: "433947905280",
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    ...overrides,
  };
}

function rpcRequest(method, params = {}, options = {}) {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    "x-otya-ai-core-token": SERVICE_TOKEN,
    "MCP-Protocol-Version": PROTOCOL,
    "Mcp-Method": method,
  });
  if (method === "tools/call" && typeof params.name === "string") {
    headers.set("Mcp-Name", params.name);
  }
  for (const [key, value] of Object.entries(options.headers || {})) headers.set(key, value);
  const body = {
    jsonrpc: "2.0",
    id: options.id ?? 1,
    method,
    params: {
      ...params,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": PROTOCOL,
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
  };
  return new Request("https://otya-end/internal/ai/mcp", {
    method: options.method || "POST",
    headers,
    body: options.body ?? JSON.stringify(body),
  });
}

async function json(response) {
  return response.json();
}

function base64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function makeServiceAccount(projectId) {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const pemLines = base64(der).match(/.{1,64}/g) || [];
  return JSON.stringify({
    type: "service_account",
    project_id: projectId,
    client_email: "otya-mcp-reader@" + projectId + ".iam.gserviceaccount.com",
    private_key: "-----BEGIN PRIVATE KEY-----\n" + pemLines.join("\n") + "\n-----END PRIVATE KEY-----\n",
    token_uri: "https://oauth2.googleapis.com/token",
  });
}

function decodeJwtPayload(assertion) {
  const part = assertion.split(".")[1];
  return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - part.length % 4) % 4)));
}

test("internal MCP rejects requests without the O-to-OEnd service token", async () => {
  const request = rpcRequest("tools/list", {}, {
    headers: { "x-otya-ai-core-token": "" },
  });
  const response = await handleAiInternalRequest(request, makeEnv());
  assert.equal(response.status, 401);
  assert.equal((await json(response)).error, "unauthorized");
});

test("internal MCP remains disabled until explicitly enabled", async () => {
  const response = await handleAiInternalRequest(
    rpcRequest("tools/list"),
    makeEnv({ MCP_INTERNAL_ENABLED: "false" }),
  );
  assert.equal(response.status, 404);
});

test("internal MCP exposes only the two approved read-only provider tools", async () => {
  const response = await handleAiInternalRequest(rpcRequest("tools/list"), makeEnv());
  const body = await json(response);
  assert.equal(response.status, 200);
  assert.equal(body.result.resultType, "complete");
  assert.equal(body.result.cacheScope, "private");
  assert.deepEqual(body.result.tools.map(tool => tool.name), [
    "otya_firebase_remote_config_summary",
    "otya_google_cloud_project_summary",
  ]);
  for (const tool of body.result.tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  assert.doesNotMatch(JSON.stringify(body.result.tools), /iam_policy|set_iam_policy|deploy|delete|create_secret|execute_command/i);
});

test("internal MCP validates the protocol method and name headers", async () => {
  const method = rpcRequest("tools/list", {}, {
    headers: { "Mcp-Method": "tools/call" },
  });
  const methodResponse = await handleAiInternalRequest(method, makeEnv());
  assert.equal(methodResponse.status, 400);
  assert.equal((await json(methodResponse)).error.code, -32020);

  const name = rpcRequest("tools/call", {
    name: "otya_firebase_remote_config_summary",
    arguments: {},
  }, {
    headers: { "Mcp-Name": "otya_google_cloud_project_summary" },
  });
  const nameResponse = await handleAiInternalRequest(name, makeEnv());
  assert.equal(nameResponse.status, 400);
  assert.equal((await json(nameResponse)).error.code, -32020);
});

test("Firebase tool reports setup-required without a matching service account and performs no provider call", async () => {
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected_fetch"); };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_firebase_remote_config_summary",
      arguments: {},
    }), makeEnv({ FIREBASE_REMOTE_CONFIG_SERVICE_ACCOUNT_JSON: undefined }));
    const body = await json(response);
    assert.equal(response.status, 200);
    assert.equal(body.result.structuredContent.status, "setup_required");
    assert.equal(body.result.structuredContent.projectId, "otya-player");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Firebase tool returns template metadata only and never parameter values or private key data", async () => {
  const account = await makeServiceAccount("otya-player");
  const previousFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    requests.push({ address, init });
    if (address === "https://oauth2.googleapis.com/token") {
      const form = new URLSearchParams(init.body);
      const claims = decodeJwtPayload(form.get("assertion"));
      assert.equal(claims.scope, "https://www.googleapis.com/auth/firebase.remoteconfig");
      assert.equal("sub" in claims, false);
      return new Response(JSON.stringify({ access_token: "firebase-test-access-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    assert.equal(address, "https://firebaseremoteconfig.googleapis.com/v1/projects/otya-player/remoteConfig");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer firebase-test-access-token");
    return new Response(JSON.stringify({
      version: { versionNumber: "18", updateTime: "2026-12-01T10:00:00Z" },
      parameters: {
        otya_client_config_json: { defaultValue: { value: "PRIVATE-CONFIG-VALUE" } },
        otya_client_config_revision: { defaultValue: { value: "18" } },
      },
      conditions: [{ name: "Uganda", expression: "country == 'UG'" }],
      parameterGroups: {},
    }), {
      status: 200,
      headers: { "Content-Type": "application/json", etag: "W/\"test-etag\"" },
    });
  };

  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_firebase_remote_config_summary",
      arguments: {},
    }), makeEnv({ FIREBASE_REMOTE_CONFIG_SERVICE_ACCOUNT_JSON: account }));
    const body = await json(response);
    assert.equal(response.status, 200);
    assert.equal(body.result.structuredContent.status, "connected");
    assert.equal(body.result.structuredContent.projectId, "otya-player");
    assert.equal(body.result.structuredContent.versionNumber, "18");
    assert.equal(body.result.structuredContent.parameterCount, 2);
    assert.deepEqual(body.result.structuredContent.parameterNames, [
      "otya_client_config_json",
      "otya_client_config_revision",
    ]);
    assert.equal(body.result.structuredContent.valuesWithheld, true);
    assert.doesNotMatch(JSON.stringify(body.result), /PRIVATE-CONFIG-VALUE|BEGIN PRIVATE KEY|firebase-test-access-token/);
    assert.equal(requests.length, 2);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Google Cloud tool does not reuse the Firebase service account or make a request when its own credential is absent", async () => {
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected_fetch"); };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_google_cloud_project_summary",
      arguments: {},
    }), makeEnv({ FIREBASE_REMOTE_CONFIG_SERVICE_ACCOUNT_JSON: await makeServiceAccount("otya-player") }));
    const body = await json(response);
    assert.equal(response.status, 200);
    assert.equal(body.result.structuredContent.status, "setup_required");
    assert.equal(body.result.structuredContent.projectId, "otya-hq");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Google Cloud tool reads only the configured project summary with a read-only OAuth scope", async () => {
  const account = await makeServiceAccount("otya-hq");
  const previousFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    requests.push({ address, init });
    if (address === "https://oauth2.googleapis.com/token") {
      const form = new URLSearchParams(init.body);
      const claims = decodeJwtPayload(form.get("assertion"));
      assert.equal(claims.scope, "https://www.googleapis.com/auth/cloud-platform.read-only");
      assert.equal("sub" in claims, false);
      return new Response(JSON.stringify({ access_token: "gcp-test-access-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    assert.equal(address, "https://cloudresourcemanager.googleapis.com/v3/projects/433947905280");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer gcp-test-access-token");
    return new Response(JSON.stringify({
      name: "projects/433947905280",
      projectId: "otya-hq",
      projectNumber: "433947905280",
      displayName: "Otya HQ",
      state: "ACTIVE",
      createTime: "2026-01-01T00:00:00Z",
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_google_cloud_project_summary",
      arguments: {},
    }), makeEnv({ GCP_OPERATIONS_SERVICE_ACCOUNT_JSON: account }));
    const body = await json(response);
    assert.equal(response.status, 200);
    assert.equal(body.result.structuredContent.status, "connected");
    assert.equal(body.result.structuredContent.projectId, "otya-hq");
    assert.equal(body.result.structuredContent.projectNumber, "433947905280");
    assert.equal(body.result.structuredContent.lifecycleState, "ACTIVE");
    assert.equal(body.result.structuredContent.readOnly, true);
    assert.doesNotMatch(JSON.stringify(body.result), /BEGIN PRIVATE KEY|gcp-test-access-token/);
    assert.equal(requests.length, 2);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Google Cloud service-account project mismatch is rejected before contacting Google", async () => {
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected_fetch"); };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_google_cloud_project_summary",
      arguments: {},
    }), makeEnv({ GCP_OPERATIONS_SERVICE_ACCOUNT_JSON: await makeServiceAccount("wrong-project") }));
    const body = await json(response);
    assert.equal(body.result.structuredContent.status, "setup_required");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});


test("internal MCP rejects oversized request bodies before JSON parsing", async () => {
  const request = rpcRequest("tools/list", {}, {
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) + " ".repeat(33 * 1024),
  });
  const response = await handleAiInternalRequest(request, makeEnv());
  assert.equal(response.status, 413);
  assert.equal((await json(response)).error, "request_body_too_large");
});

test("internal MCP fails closed when the existing OEnd rate limiter is unavailable", async () => {
  const response = await handleAiInternalRequest(
    rpcRequest("tools/list"),
    makeEnv({ RATE_LIMITER: undefined }),
  );
  assert.equal(response.status, 503);
  assert.equal((await json(response)).error, "rate_limiter_unavailable");
});

test("unknown internal tools and arbitrary arguments fail closed", async () => {
  const unknown = await handleAiInternalRequest(rpcRequest("tools/call", {
    name: "gcloud_execute",
    arguments: {},
  }), makeEnv());
  assert.equal((await json(unknown)).error.code, -32602);

  const invalid = await handleAiInternalRequest(rpcRequest("tools/call", {
    name: "otya_firebase_remote_config_summary",
    arguments: { projectId: "attacker-project" },
  }), makeEnv());
  assert.equal((await json(invalid)).result.isError, true);
});
