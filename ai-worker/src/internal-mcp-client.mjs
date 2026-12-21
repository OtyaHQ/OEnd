import { readBoundedUtf8, isRecord } from "../../src/lib/mcp/transport.mjs";
import { INTERNAL_MCP_TOOL_NAMES, internalMcpArguments } from "../../src/lib/mcp/internal-operations-policy.mjs";

const MCP_VERSION = "2026-07-28";
const MCP_PATH = "https://otya-end/internal/ai/mcp";
const MAX_RESPONSE_BYTES = 128 * 1024;

async function serviceToken(env) {
  const value = env?.OTYA_AI_CORE_SERVICE_TOKEN;
  if (typeof value === "string") return value;
  if (value && typeof value.get === "function") {
    try { const secret = await value.get(); return typeof secret === "string" ? secret : ""; } catch { return ""; }
  }
  return "";
}

/**
 * Calls the private OEnd MCP endpoint over the O Worker -> OEnd Service Binding.
 * The user-facing owner console checks its admin/MFA session before any route
 * reaches this client. The MCP bearer is a separate, internal service identity.
 */
export async function callOtyaInternalMcpTool(env, name, args = {}) {
  if (!INTERNAL_MCP_TOOL_NAMES.includes(name)) throw new Error("internal_mcp_tool_not_allowed");
  const safeArgs = internalMcpArguments(name, args);
  if (!safeArgs) throw new Error("internal_mcp_arguments_not_allowed");
  if (!env?.CORE || typeof env.CORE.fetch !== "function") {
    throw new Error("internal_mcp_service_unavailable");
  }
  const token = await serviceToken(env);
  if (token.length < 32) throw new Error("internal_mcp_service_auth_not_configured");

  const method = "tools/call";
  const body = {
    jsonrpc: "2.0",
    id: crypto.randomUUID(),
    method,
    params: {
      name,
      arguments: safeArgs,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": MCP_VERSION,
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
  };
  const request = new Request(MCP_PATH, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream",
      "MCP-Protocol-Version": MCP_VERSION,
      "Mcp-Method": method,
      "Mcp-Name": name,
      "x-otya-ai-core-token": token,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });

  let response;
  try {
    response = await env.CORE.fetch(request);
  } catch {
    throw new Error("internal_mcp_service_unavailable");
  }
  if (!response.ok) {
    try { void response.body?.cancel().catch(() => {}); } catch {}
    throw new Error("internal_mcp_http_" + response.status);
  }
  let payload;
  try {
    payload = JSON.parse(await readBoundedUtf8(response, MAX_RESPONSE_BYTES));
  } catch {
    throw new Error("internal_mcp_protocol_error");
  }
  if (!isRecord(payload) || payload.jsonrpc !== "2.0" || payload.id !== body.id || payload.error
    || !isRecord(payload.result) || payload.result.resultType !== "complete" || payload.result.isError === true) {
    throw new Error("internal_mcp_protocol_error");
  }
  const data = payload.result.structuredContent;
  if (!isRecord(data)) throw new Error("internal_mcp_invalid_tool_result");
  return data;
}
