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

test("internal MCP discovery describes the complete private read-only tool boundary", async () => {
  const response = await handleAiInternalRequest(rpcRequest("server/discover"), makeEnv());
  const body = await json(response);
  assert.equal(response.status, 200);
  assert.match(body.result.instructions, /Firebase Remote Config metadata/);
  assert.match(body.result.instructions, /Google Cloud project summary/);
  assert.match(body.result.instructions, /Cloudflare Worker inventory metadata/);
  assert.match(body.result.instructions, /allowlisted GitHub repository\/Actions summaries/);
  assert.match(body.result.instructions, /No IAM, secrets, source code, logs, artifacts, deployments, writes/);
});

test("internal MCP exposes only the four approved read-only provider tools", async () => {
  const response = await handleAiInternalRequest(rpcRequest("tools/list"), makeEnv());
  const body = await json(response);
  assert.equal(response.status, 200);
  assert.equal(body.result.resultType, "complete");
  assert.equal(body.result.cacheScope, "private");
  assert.deepEqual(body.result.tools.map(tool => tool.name), [
    "otya_firebase_remote_config_summary",
    "otya_google_cloud_project_summary",
    "otya_cloudflare_workers_summary",
    "otya_github_repository_summary",
  ]);
  for (const tool of body.result.tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  const github = body.result.tools.find(tool => tool.name === "otya_github_repository_summary");
  assert.deepEqual(github.inputSchema.properties.repository.enum, [
    "OtyaHQ/OEnd", "OtyaHQ/Atlas-Otya", "OtyaHQ/.github",
  ]);
  assert.doesNotMatch(JSON.stringify(body.result.tools), /iam_policy|set_iam_policy|\bdeploy\b|\bdelete\b|create_secret|execute_command/i);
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
    assert.equal(body.result.structuredContent.projectId, "otya-client-prod");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Firebase tool returns template metadata only and never parameter values or private key data", async () => {
  const account = await makeServiceAccount("otya-client-prod");
  const previousFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    requests.push({ address, init });
    if (address === "https://oauth2.googleapis.com/token") {
      const form = new URLSearchParams(init.body);
      const claims = decodeJwtPayload(form.get("assertion"));
      assert.equal(claims.scope, "https://www.googleapis.com/auth/firebase.remoteconfig");
      assert.equal(claims.iss, "otya-mcp-reader@otya-client-prod.iam.gserviceaccount.com");
      assert.equal("sub" in claims, false);
      return new Response(JSON.stringify({ access_token: "firebase-test-access-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    assert.equal(address, "https://firebaseremoteconfig.googleapis.com/v1/projects/otya-client-prod/remoteConfig");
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
    assert.equal(body.result.structuredContent.projectId, "otya-client-prod");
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
      assert.equal(claims.scope, "https://www.googleapis.com/auth/cloudplatformprojects.readonly");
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


test("Cloudflare Workers tool reports setup-required without a dedicated read-only credential", async () => {
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected_fetch"); };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_cloudflare_workers_summary",
      arguments: {},
    }), makeEnv({ CLOUDFLARE_ACCOUNT_ID: "a".repeat(32) }));
    const body = await json(response);
    assert.equal(body.result.structuredContent.status, "setup_required");
    assert.equal(body.result.structuredContent.provider, "cloudflare-workers");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Cloudflare Workers tool reads only bounded Worker metadata and never returns its token", async () => {
  const previousFetch = globalThis.fetch;
  let calledUrl = "";
  globalThis.fetch = async (url, init = {}) => {
    calledUrl = String(url);
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer cf-read-only-test-token-123456789");
    assert.equal(init.method, undefined);
    return new Response(JSON.stringify({
      success: true,
      result_info: { page: 1, per_page: 50, total_count: 61, total_pages: 2 },
      result: [{
        id: "sensitive-worker-id",
        name: "oend",
        created_on: "2026-10-01T00:00:00Z",
        deployed_on: "2026-12-01T00:00:00Z",
        updated_on: "2026-12-02T00:00:00Z",
        logpush: false,
        observability: { enabled: true },
        url: "https://internal-preview.workers.dev",
      }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_cloudflare_workers_summary",
      arguments: {},
    }), makeEnv({
      CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
      CLOUDFLARE_READONLY_API_TOKEN: "cf-read-only-test-token-123456789",
    }));
    const body = await json(response);
    assert.equal(new URL(calledUrl).pathname, "/client/v4/accounts/" + "a".repeat(32) + "/workers/workers");
    assert.equal(new URL(calledUrl).searchParams.get("per_page"), "50");
    assert.equal(body.result.structuredContent.status, "connected");
    assert.equal(body.result.structuredContent.totalCount, 61);
    assert.equal(body.result.structuredContent.truncated, true);
    assert.deepEqual(body.result.structuredContent.workers, [{
      name: "oend",
      createdOn: "2026-10-01T00:00:00Z",
      deployedOn: "2026-12-01T00:00:00Z",
      updatedOn: "2026-12-02T00:00:00Z",
      observabilityEnabled: true,
      logpushEnabled: false,
    }]);
    assert.doesNotMatch(JSON.stringify(body.result), /cf-read-only-test-token|sensitive-worker-id|internal-preview/);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("GitHub tool returns setup-required without its separate read-only token", async () => {
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected_fetch"); };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_github_repository_summary",
      arguments: { repository: "OtyaHQ/OEnd" },
    }), makeEnv());
    const body = await json(response);
    assert.equal(body.result.structuredContent.status, "setup_required");
    assert.equal(body.result.structuredContent.repository, "OtyaHQ/OEnd");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("GitHub tool restricts repository selection and never returns its token", async () => {
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls++;
    const address = String(url);
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer github-read-only-test-token-123456789");
    if (address === "https://api.github.com/repos/OtyaHQ/OEnd") {
      return new Response(JSON.stringify({
        full_name: "OtyaHQ/OEnd",
        private: true,
        visibility: "private",
        default_branch: "main",
        archived: false,
        updated_at: "2026-12-14T12:00:00Z",
        pushed_at: "2026-12-14T11:00:00Z",
        clone_url: "https://github.com/OtyaHQ/OEnd.git",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (address === "https://api.github.com/repos/OtyaHQ/OEnd/actions/runs?per_page=5") {
      return new Response(JSON.stringify({
        total_count: 2,
        workflow_runs: [{
          name: "Validate Otya source",
          event: "push",
          status: "completed",
          conclusion: "success",
          run_number: 812,
          created_at: "2026-12-14T10:00:00Z",
          updated_at: "2026-12-14T10:05:00Z",
          html_url: "https://github.com/OtyaHQ/OEnd/actions/runs/12345",
          head_sha: "sensitive-commit-metadata",
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("unexpected_github_endpoint");
  };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_github_repository_summary",
      arguments: { repository: "OtyaHQ/OEnd" },
    }), makeEnv({ GITHUB_READONLY_TOKEN: "github-read-only-test-token-123456789" }));
    const body = await json(response);
    assert.equal(calls, 2);
    assert.equal(body.result.structuredContent.status, "connected");
    assert.equal(body.result.structuredContent.repository, "OtyaHQ/OEnd");
    assert.equal(body.result.structuredContent.visibility, "private");
    assert.equal(body.result.structuredContent.defaultBranch, "main");
    assert.equal(body.result.structuredContent.workflowRunCount, 2);
    assert.equal(body.result.structuredContent.latestWorkflowRuns[0].conclusion, "success");
    assert.doesNotMatch(JSON.stringify(body.result), /github-read-only-test-token|sensitive-commit-metadata|clone_url/);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("GitHub tool rejects arbitrary repositories and extra arguments before provider access", async () => {
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected_fetch"); };
  try {
    const unknown = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_github_repository_summary",
      arguments: { repository: "attacker/other-repo" },
    }), makeEnv({ GITHUB_READONLY_TOKEN: "github-read-only-test-token-123456789" }));
    assert.equal((await json(unknown)).result.isError, true);
    const extra = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_github_repository_summary",
      arguments: { repository: "OtyaHQ/OEnd", token: "caller-controlled" },
    }), makeEnv({ GITHUB_READONLY_TOKEN: "github-read-only-test-token-123456789" }));
    assert.equal((await json(extra)).result.isError, true);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Google Cloud rejects missing or malformed project number before credential exchange", async () => {
  const account = await makeServiceAccount("otya-hq");
  const previousFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected_fetch"); };
  try {
    for (const number of ["", "not-a-number", "0", "123/another-project"]) {
      const res = await handleAiInternalRequest(rpcRequest("tools/call", {
        name: "otya_google_cloud_project_summary", arguments: {},
      }), makeEnv({ GCP_OPERATIONS_SERVICE_ACCOUNT_JSON: account, GCP_PROJECT_NUMBER: number }));
      assert.equal((await json(res)).result.structuredContent.status, "setup_required");
    }
    assert.equal(calls, 0);
  } finally { globalThis.fetch = previousFetch; }
});

test("Google Cloud requires a verified exact project resource name and ID", async () => {
  const account = await makeServiceAccount("otya-hq");
  const previousFetch = globalThis.fetch;
  try {
    for (const metadata of [{}, {name:"projects/433947905280"}, {projectId:"otya-hq"},
      {name:"projects/12345",projectId:"otya-hq"}, {name:"projects/433947905280",projectId:"wrong-project"}]) {
      globalThis.fetch = async (url, init) => {
        assert.equal(init.redirect, "error");
        if (String(url) === "https://oauth2.googleapis.com/token") {
          return new Response(JSON.stringify({access_token:"test-readonly-token"}));
        }
        return new Response(JSON.stringify(metadata));
      };
      const res = await handleAiInternalRequest(rpcRequest("tools/call", {
        name: "otya_google_cloud_project_summary", arguments: {},
      }), makeEnv({GCP_OPERATIONS_SERVICE_ACCOUNT_JSON: {get:async () => account}}));
      assert.equal((await json(res)).result.structuredContent.status, "project_identity_mismatch");
    }
  } finally { globalThis.fetch = previousFetch; }
});

test("oversized Google OAuth response fails closed before a Cloud API request", async () => {
  const account = await makeServiceAccount("otya-hq");
  const previousFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    assert.equal(String(url), "https://oauth2.googleapis.com/token");
    return new Response(JSON.stringify({access_token:"x".repeat(20000)}));
  };
  try {
    const res = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_google_cloud_project_summary", arguments: {},
    }), makeEnv({GCP_OPERATIONS_SERVICE_ACCOUNT_JSON: account}));
    assert.equal((await json(res)).result.structuredContent.status, "unavailable");
    assert.equal(calls, 1);
  } finally { globalThis.fetch = previousFetch; }
});

test("private MCP rejects malformed capabilities and non-integer IDs before provider calls", async () => {
  const request = rpcRequest("tools/list");
  const body = await request.json();
  body.params._meta["io.modelcontextprotocol/clientCapabilities"] = [];
  const invalidMeta = await handleAiInternalRequest(rpcRequest("tools/list", {}, { body: JSON.stringify(body) }), makeEnv());
  assert.equal(invalidMeta.status, 400);
  assert.equal((await json(invalidMeta)).error.code, -32020);
  const invalidRpc = await handleAiInternalRequest(rpcRequest("tools/list", {}, { id: 1.5 }), makeEnv());
  assert.equal(invalidRpc.status, 400);
  assert.equal((await json(invalidRpc)).error.code, -32600);
});

test("private MCP rejects null arguments using the shared client policy", async () => {
  const result = await handleAiInternalRequest(rpcRequest("tools/call", { name: "otya_cloudflare_workers_summary", arguments: null }), makeEnv());
  assert.equal(result.status, 200);
  assert.equal((await json(result)).result.isError, true);
});


test("retired repositories cannot trigger provider fetches", async () => {
  const previousFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected provider call"); };
  try {
    for (const repository of ["OtyaHQ/O", "OtyaHQ/Omy", "OtyaHQ/OPoint", "OtyaHQ/OHub", "OtyaHQ/OWeb", "another/OEnd"]) {
      const response = await handleAiInternalRequest(rpcRequest("tools/call", {
        name: "otya_github_repository_summary", arguments: { repository },
      }), makeEnv());
      assert.equal((await json(response)).result.isError, true, repository);
    }
    assert.equal(calls, 0);
  } finally { globalThis.fetch = previousFetch; }
});

test("retired Remote Config credential cannot contact OAuth or the old Firebase project", async () => {
  const legacy = await makeServiceAccount("otya-player");
  let calls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; return Response.json({access_token:"synthetic-test-token"}); };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_firebase_remote_config_summary", arguments: {},
    }), makeEnv({ FIREBASE_PROJECT_ID:"otya-player", FIREBASE_REMOTE_CONFIG_SERVICE_ACCOUNT_JSON:legacy }));
    const result = (await json(response)).result.structuredContent;
    assert.equal(result.status, "setup_required");
    assert.equal(result.projectId, "otya-client-prod");
    assert.equal(calls,0);
  } finally { globalThis.fetch = previousFetch; }
});

test("internal GCP target cannot be replaced by a matching alternate project and credential", async () => {
  const alternative = await makeServiceAccount("alternate-project");
  let calls = 0, reads = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected_fetch"); };
  try {
    const response = await handleAiInternalRequest(rpcRequest("tools/call", {
      name: "otya_google_cloud_project_summary", arguments: {},
    }), makeEnv({GCP_PROJECT_ID:"alternate-project", GCP_PROJECT_NUMBER:"123456789",GCP_OPERATIONS_SERVICE_ACCOUNT_JSON:{get:async()=>{reads++;return alternative;}}}));
    assert.equal((await json(response)).result.structuredContent.status,"setup_required");
    assert.equal(reads,0);
    assert.equal(calls,0);
  } finally { globalThis.fetch = previousFetch; }
});

test("Google credentials with a mismatched issuer or non-service-account type fail before token exchange", async () => {
  const original=JSON.parse(await makeServiceAccount("otya-hq"));
  let calls=0;
  const previousFetch=globalThis.fetch;
  globalThis.fetch=async()=>{calls++; throw new Error("unexpected_fetch");};
  try {
    for (const overrides of [
      {client_email:"synthetic-reader@alternate-project.iam.gserviceaccount.com"},
      {type:"authorized_user"},
      {private_key:"not-a-private-key"},
      {padding:"x".repeat(65536)},
    ]) {
      const response=await handleAiInternalRequest(rpcRequest("tools/call",{name:"otya_google_cloud_project_summary",arguments:{}}),
        makeEnv({GCP_OPERATIONS_SERVICE_ACCOUNT_JSON:JSON.stringify({...original,...overrides})}));
      assert.equal((await json(response)).result.structuredContent.status,"setup_required");
    }
    assert.equal(calls,0);
  } finally {globalThis.fetch=previousFetch;}
});
