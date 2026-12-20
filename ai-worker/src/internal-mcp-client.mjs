const MCP_VERSION = "2026-07-28";
const MCP_PATH = "https://otya-end/internal/ai/mcp";
const INTERNAL_GITHUB_REPOSITORIES = new Set([
  "OtyaHQ/OEnd",
  "OtyaHQ/O",
  "OtyaHQ/Omy",
  "OtyaHQ/OPoint",
  "OtyaHQ/OHub",
  "OtyaHQ/OWeb",
  "OtyaHQ/.github",
]);
const INTERNAL_TOOLS = new Set([
  "otya_firebase_remote_config_summary",
  "otya_google_cloud_project_summary",
  "otya_cloudflare_workers_summary",
  "otya_github_repository_summary",
]);

async function serviceToken(env) {
  const value = env?.OTYA_AI_CORE_SERVICE_TOKEN;
  if (typeof value === "string") return value;
  if (value && typeof value.get === "function") {
    try { return String(await value.get() || ""); } catch { return ""; }
  }
  return "";
}

/**
 * Calls the private OEnd MCP endpoint over the O Worker -> OEnd Service Binding.
 * The user-facing owner console checks its admin/MFA session before any route
 * reaches this client. The MCP bearer is a separate, internal service identity.
 */
export async function callOtyaInternalMcpTool(env, name, args = {}) {
  if (!INTERNAL_TOOLS.has(name)) throw new Error("internal_mcp_tool_not_allowed");
  const safeArgs = name === "otya_github_repository_summary"
    ? args && typeof args === "object" && !Array.isArray(args)
      && Object.keys(args).length === 1
      && typeof args.repository === "string"
      && INTERNAL_GITHUB_REPOSITORIES.has(args.repository)
        ? { repository: args.repository }
        : null
    : args && typeof args === "object" && !Array.isArray(args) && Object.keys(args).length === 0
      ? {}
      : null;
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

  const response = await env.CORE.fetch(request);
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error("internal_mcp_http_" + response.status);
  if (!payload || payload.jsonrpc !== "2.0" || payload.error) {
    throw new Error("internal_mcp_protocol_error");
  }
  const data = payload.result?.structuredContent;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("internal_mcp_invalid_tool_result");
  }
  return data;
}
