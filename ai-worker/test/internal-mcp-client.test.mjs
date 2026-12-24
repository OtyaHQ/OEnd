import test from "node:test";
import assert from "node:assert/strict";
import { callOtyaInternalMcpTool } from "../src/internal-mcp-client.mjs";

test("private MCP client uses the OEnd service binding and its dedicated service token", async () => {
  let captured;
  const env = {
    OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters",
    CORE: {
      fetch: async request => {
        captured = request;
        return new Response(JSON.stringify({
          jsonrpc: "2.0",
          id: (await request.clone().json()).id,
          result: {
            resultType: "complete",
            structuredContent: {
              provider: "firebase-remote-config",
              status: "connected",
              valuesWithheld: true,
            },
          },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
  };
  const result = await callOtyaInternalMcpTool(env, "otya_firebase_remote_config_summary");
  assert.equal(result.provider, "firebase-remote-config");
  assert.equal(result.valuesWithheld, true);
  assert.equal(new URL(captured.url).pathname, "/internal/ai/mcp");
  assert.equal(captured.method, "POST");
  assert.equal(captured.headers.get("x-otya-ai-core-token"), env.OTYA_AI_CORE_SERVICE_TOKEN);
  assert.equal(captured.headers.get("MCP-Protocol-Version"), "2026-07-28");
  assert.equal(captured.headers.get("Mcp-Method"), "tools/call");
  assert.equal(captured.headers.get("Mcp-Name"), "otya_firebase_remote_config_summary");
  const body = await captured.clone().json();
  assert.equal(body.method, "tools/call");
  assert.equal(body.params.name, "otya_firebase_remote_config_summary");
  assert.deepEqual(body.params.arguments, {});
});

test("private MCP client rejects any tool outside its fixed allowlist", async () => {
  let calls = 0;
  const env = {
    OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters",
    CORE: { fetch: async () => { calls++; throw new Error("unexpected"); } },
  };
  await assert.rejects(
    callOtyaInternalMcpTool(env, "gcloud_execute"),
    /internal_mcp_tool_not_allowed/,
  );
  assert.equal(calls, 0);
});

test("private MCP client passes only allowlisted GitHub repository arguments", async () => {
  let captured;
  const env = {
    OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters",
    CORE: {
      fetch: async request => {
        captured = request;
        return new Response(JSON.stringify({
          jsonrpc: "2.0",
          id: (await request.clone().json()).id,
          result: {
            resultType: "complete",
            structuredContent: { provider: "github", repository: "OtyaHQ/OEnd", status: "connected" },
          },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
  };
  const result = await callOtyaInternalMcpTool(env, "otya_github_repository_summary", { repository: "OtyaHQ/OEnd" });
  assert.equal(result.repository, "OtyaHQ/OEnd");
  const body = await captured.clone().json();
  assert.equal(body.params.name, "otya_github_repository_summary");
  assert.deepEqual(body.params.arguments, { repository: "OtyaHQ/OEnd" });
  assert.equal(captured.headers.get("Mcp-Name"), "otya_github_repository_summary");
});

test("private MCP client rejects caller-controlled repositories and extra tool arguments", async () => {
  let calls = 0;
  const env = {
    OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters",
    CORE: { fetch: async () => { calls++; throw new Error("unexpected"); } },
  };
  await assert.rejects(
    callOtyaInternalMcpTool(env, "otya_github_repository_summary", { repository: "attacker/repo" }),
    /internal_mcp_arguments_not_allowed/,
  );
  await assert.rejects(
    callOtyaInternalMcpTool(env, "otya_cloudflare_workers_summary", { account_id: "caller-controlled" }),
    /internal_mcp_arguments_not_allowed/,
  );
  assert.equal(calls, 0);
});

test("private MCP client fails closed without its internal service identity", async () => {
  await assert.rejects(
    callOtyaInternalMcpTool({ CORE: { fetch: async () => new Response("{}") } }, "otya_firebase_remote_config_summary"),
    /internal_mcp_service_auth_not_configured/,
  );
  await assert.rejects(
    callOtyaInternalMcpTool({ OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters" }, "otya_firebase_remote_config_summary"),
    /internal_mcp_service_unavailable/,
  );
});

test("private MCP client rejects malformed or failed protocol responses", async () => {
  const env = {
    OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters",
    CORE: { fetch: async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Unknown tool" } })) },
  };
  await assert.rejects(
    callOtyaInternalMcpTool(env, "otya_firebase_remote_config_summary"),
    /internal_mcp_protocol_error/,
  );
});

test("private MCP rejects a mismatched response ID and tool error result", async () => {
  for (const fault of ["id", "error", "type"]) {
    const env = {
      OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters",
      CORE: { async fetch(request) {
        const body = await request.json();
        return Response.json({
          jsonrpc: "2.0",
          id: fault === "id" ? "different-request" : body.id,
          result: {
            resultType: fault === "type" ? "incomplete" : "complete",
            isError: fault === "error",
            structuredContent: { status: "connected" },
          },
        });
      } },
    };
    await assert.rejects(callOtyaInternalMcpTool(env, "otya_cloudflare_workers_summary"), /internal_mcp_protocol_error/);
  }
});

test("private MCP caps response bytes and never exposes a binding exception", async () => {
  const token = "private-service-token-longer-than-32-characters";
  const large = {
    OTYA_AI_CORE_SERVICE_TOKEN: token,
    CORE: { async fetch(request) {
      const body = await request.json();
      return Response.json({ jsonrpc: "2.0", id: body.id, result: { resultType: "complete", structuredContent: { value: "x".repeat(129 * 1024) } } });
    } },
  };
  await assert.rejects(callOtyaInternalMcpTool(large, "otya_cloudflare_workers_summary"), /internal_mcp_protocol_error/);
  const broken = { OTYA_AI_CORE_SERVICE_TOKEN: token, CORE: { async fetch() { throw new Error("unexpected private provider credential " + token); } } };
  await assert.rejects(callOtyaInternalMcpTool(broken, "otya_cloudflare_workers_summary"), error => {
    assert.equal(error.message, "internal_mcp_service_unavailable");
    assert.equal(error.message.includes(token), false);
    return true;
  });
});

test("private MCP rejects null and non-record tool arguments before the binding call", async () => {
  let calls = 0;
  const env = { OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters", CORE: { async fetch() { calls++; } } };
  for (const args of [null, [], new Date()]) {
    await assert.rejects(callOtyaInternalMcpTool(env, "otya_cloudflare_workers_summary", args), /internal_mcp_arguments_not_allowed/);
  }
  assert.equal(calls, 0);
});


test("private MCP client cannot call retired repository names", async () => {
  let calls = 0;
  const env = { OTYA_AI_CORE_SERVICE_TOKEN: "private-service-token-longer-than-32-characters", CORE: { async fetch() { calls++; } } };
  for (const repository of ["OtyaHQ/O", "OtyaHQ/Omy", "OtyaHQ/OPoint", "OtyaHQ/OHub", "OtyaHQ/OWeb"]) {
    await assert.rejects(callOtyaInternalMcpTool(env, "otya_github_repository_summary", { repository }), /internal_mcp_arguments_not_allowed/);
  }
  assert.equal(calls, 0);
});
