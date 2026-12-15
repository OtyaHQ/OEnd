const CURRENT_PROTOCOL_VERSION = "2026-07-28";
const LEGACY_PROTOCOL_VERSION = "2025-11-25";
const MAX_BODY_BYTES = 64 * 1024;
const SERVICE_TIMEOUT_MS = 4000;

const SERVER_INFO = {
  name: "otya-ecosystem-mcp",
  version: "0.1.0",
  description: "Public, read-only Otya ecosystem information",
  websiteUrl: "https://otya.site/",
};

const SERVER_INSTRUCTIONS =
  "This endpoint exposes only public, read-only Otya information. Use otya_public_catalog for the public product overview and otya_public_status for sanitized aggregate service health. It does not provide owner administration, account data, infrastructure credentials, arbitrary command execution, financial operations, or write tools.";

const TOOLS = [
  {
    name: "otya_public_catalog",
    title: "Otya public product catalogue",
    description:
      "Returns a public-safe overview of Otya products and the public documentation entry point. Does not return private owner tools, credentials, customer records, or internal infrastructure configuration.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "otya_public_status",
    title: "Otya public service status",
    description:
      "Checks a small set of public-facing service health signals and returns only aggregate operational/degraded states. It never returns account data, logs, secrets, database details, or internal resource identifiers.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

function httpError(message, status, headers = {}) {
  return jsonResponse({ error: message }, status, headers);
}

function rpcError(id, code, message, status = 200, headers = {}, data) {
  return jsonResponse({
    jsonrpc: "2.0",
    id: id === undefined ? null : id,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  }, status, headers);
}

function headerMismatch(id, message, headers = {}) {
  return rpcError(id, -32020, message, 400, headers);
}

function unsupportedProtocolVersion(id, requested, headers = {}) {
  return rpcError(id, -32022, "Unsupported MCP protocol version", 400, headers, {
    supported: [CURRENT_PROTOCOL_VERSION, LEGACY_PROTOCOL_VERSION],
    requested: String(requested || "missing"),
  });
}

function allowedOrigins(env) {
  const configured = typeof env.MCP_ALLOWED_ORIGINS === "string"
    ? env.MCP_ALLOWED_ORIGINS.split(",").map(value => value.trim()).filter(Boolean)
    : [];
  return new Set(["https://api.otya.site", ...configured]);
}

function originHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return { allowed: true, headers: { Vary: "Origin" } };
  if (!allowedOrigins(env).has(origin)) {
    return { allowed: false, headers: { Vary: "Origin" } };
  }
  return {
    allowed: true,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Method, Mcp-Name",
      "Access-Control-Expose-Headers": "MCP-Protocol-Version",
      Vary: "Origin",
    },
  };
}

async function readBodyLimited(request) {
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    throw new RangeError("Request body too large");
  }
  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new RangeError("Request body too large");
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function probeService(binding, url, expectedStatus, requireOkBody = false) {
  if (!binding || typeof binding.fetch !== "function") return false;
  try {
    const response = await binding.fetch(new Request(url, {
      method: "GET",
      signal: AbortSignal.timeout(SERVICE_TIMEOUT_MS),
    }));
    if (response.status !== expectedStatus) {
      try { await response.body?.cancel(); } catch {}
      return false;
    }
    if (!requireOkBody) {
      try { await response.body?.cancel(); } catch {}
      return true;
    }
    const body = await response.json().catch(() => null);
    return body?.ok === true;
  } catch {
    return false;
  }
}

function publicCatalog() {
  return {
    ecosystem: "Otya",
    platform: "Otya OS",
    documentationUrl: "https://otya.site/docs/",
    products: [
      {
        name: "OEnd",
        purpose: "Shared backend, service integration, and public API gateway.",
      },
      {
        name: "OID",
        purpose: "Shared identity and account-security service.",
      },
      {
        name: "Opoint",
        purpose: "Retail and business operations.",
      },
      {
        name: "Omy Play",
        purpose: "Local-first music and video application.",
      },
      {
        name: "OHub",
        purpose: "Public developer and partner documentation.",
      },
    ],
    accessBoundary:
      "Private owner administration and privileged infrastructure operations are not part of this public catalogue.",
  };
}

async function publicStatus(env) {
  const [accountsOk, assistantOk] = await Promise.all([
    // An unauthenticated /auth/me returning 401 proves OID is reachable and
    // enforcing its authentication boundary without revealing account data.
    probeService(env.AUTH, "https://oid/auth/me", 401),
    probeService(env.AI_SUPPORT, "https://o/health", 200, true),
  ]);

  return {
    status: accountsOk && assistantOk ? "operational" : "degraded",
    components: {
      api: "operational",
      accounts: accountsOk ? "operational" : "degraded",
      assistant: assistantOk ? "operational" : "degraded",
    },
    checkedAt: new Date().toISOString(),
  };
}

function completeResult(result, protocolVersion) {
  return protocolVersion === CURRENT_PROTOCOL_VERSION
    ? { resultType: "complete", ...result }
    : result;
}

function validateCurrentMeta(body, request) {
  const params = isRecord(body.params) ? body.params : null;
  const meta = params && isRecord(params._meta) ? params._meta : null;
  if (!meta) return "MCP request metadata is required";
  if (meta["io.modelcontextprotocol/protocolVersion"] !== CURRENT_PROTOCOL_VERSION) {
    return "MCP protocol version metadata does not match the HTTP header";
  }
  if (!isRecord(meta["io.modelcontextprotocol/clientCapabilities"])) {
    return "MCP client capabilities metadata is required";
  }
  if (request.headers.get("MCP-Protocol-Version") !== CURRENT_PROTOCOL_VERSION) {
    return "MCP protocol version header is required";
  }
  return null;
}

function validateMethodHeaders(request, body, protocolVersion) {
  const methodHeader = request.headers.get("Mcp-Method");
  const nameHeader = request.headers.get("Mcp-Name");
  if (protocolVersion === CURRENT_PROTOCOL_VERSION && methodHeader !== body.method) {
    return "Mcp-Method header must match the JSON-RPC method";
  }
  if (methodHeader && methodHeader !== body.method) {
    return "Mcp-Method header does not match the JSON-RPC method";
  }

  if (body.method === "tools/call") {
    const bodyName = isRecord(body.params) ? body.params.name : undefined;
    if (typeof bodyName !== "string" || !bodyName) {
      return "Tool name is required";
    }
    if (protocolVersion === CURRENT_PROTOCOL_VERSION && nameHeader !== bodyName) {
      return "Mcp-Name header must match params.name";
    }
    if (nameHeader && nameHeader !== bodyName) {
      return "Mcp-Name header does not match params.name";
    }
  }
  return null;
}

async function executeTool(name, argumentsValue, env, requestId) {
  if (name !== "otya_public_catalog" && name !== "otya_public_status") {
    return { error: { code: -32602, message: "Unknown tool" } };
  }
  if (!isRecord(argumentsValue)) {
    return {
      result: {
        content: [{ type: "text", text: "Invalid tool arguments: an object is required." }],
        isError: true,
      },
    };
  }
  if (Object.keys(argumentsValue).length !== 0) {
    return {
      result: {
        content: [{ type: "text", text: "Invalid tool arguments: this tool does not accept parameters." }],
        isError: true,
      },
    };
  }

  let data;
  if (name === "otya_public_catalog") {
    data = publicCatalog();
  } else if (name === "otya_public_status") {
    data = await publicStatus(env);
  }

  // Operational telemetry only: no request body, credentials, user data, or
  // provider payloads are written to logs.
  console.log(JSON.stringify({
    event: "mcp_public_tool_call",
    requestId,
    tool: name,
    outcome: "success",
  }));

  return {
    result: {
      content: [{ type: "text", text: JSON.stringify(data) }],
      structuredContent: data,
    },
  };
}

export async function handlePublicMcpRequest(request, env) {
  if (env.MCP_PUBLIC_ENABLED !== "true") {
    return httpError("Not found", 404);
  }

  const cors = originHeaders(request, env);
  if (!cors.allowed) return httpError("Origin not allowed", 403, cors.headers);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors.headers });
  }
  if (request.method !== "POST") {
    return httpError("Method not allowed", 405, {
      Allow: "POST, OPTIONS",
      ...cors.headers,
    });
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return httpError("Content-Type must be application/json", 415, cors.headers);
  }
  const accept = request.headers.get("Accept") || "";
  if (accept && !accept.split(",").some(value => {
    const mediaType = value.trim().split(";")[0].toLowerCase();
    return mediaType === "application/json" || mediaType === "*/*";
  })) {
    return httpError("Accept must allow application/json", 406, cors.headers);
  }

  // The OEnd Worker already provisions a shared per-IP limiter. Fail closed
  // rather than expose an unmetered public endpoint if that binding is absent.
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip || !env.RATE_LIMITER || typeof env.RATE_LIMITER.limit !== "function") {
    return httpError("MCP service is temporarily unavailable", 503, cors.headers);
  }
  try {
    const limit = await env.RATE_LIMITER.limit({ key: "mcp:" + ip });
    if (!limit?.success) return httpError("Rate limit exceeded", 429, cors.headers);
  } catch {
    return httpError("MCP service is temporarily unavailable", 503, cors.headers);
  }

  let rawBody;
  try {
    rawBody = await readBodyLimited(request);
  } catch (error) {
    if (error instanceof RangeError) return httpError("Request body too large", 413, cors.headers);
    return rpcError(null, -32700, "Parse error", 400, cors.headers);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return rpcError(null, -32700, "Parse error", 400, cors.headers);
  }
  if (!isRecord(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return rpcError(null, -32600, "Invalid Request", 400, cors.headers);
  }
  if (body.id !== undefined && !(typeof body.id === "string" || (typeof body.id === "number" && Number.isFinite(body.id)))) {
    return rpcError(null, -32600, "Invalid Request", 400, cors.headers);
  }

  const headerVersion = request.headers.get("MCP-Protocol-Version");
  const legacyInitializeVersion = body.method === "initialize" && isRecord(body.params)
    ? body.params.protocolVersion
    : null;
  if (!headerVersion && legacyInitializeVersion !== LEGACY_PROTOCOL_VERSION) {
    return headerMismatch(body.id, "MCP-Protocol-Version header is required", cors.headers);
  }
  if (headerVersion && legacyInitializeVersion && headerVersion !== legacyInitializeVersion) {
    return headerMismatch(body.id, "MCP-Protocol-Version header does not match initialize.params.protocolVersion", cors.headers);
  }
  const protocolVersion = headerVersion || legacyInitializeVersion;

  if (protocolVersion !== CURRENT_PROTOCOL_VERSION && protocolVersion !== LEGACY_PROTOCOL_VERSION) {
    return unsupportedProtocolVersion(body.id, protocolVersion, cors.headers);
  }

  if (protocolVersion === CURRENT_PROTOCOL_VERSION) {
    const metadataError = validateCurrentMeta(body, request);
    if (metadataError) return headerMismatch(body.id, metadataError, cors.headers);
  } else if (body.method !== "initialize" && !headerVersion) {
    return rpcError(body.id, -32600, "MCP-Protocol-Version header is required", 400, cors.headers);
  }

  const headerError = validateMethodHeaders(request, body, protocolVersion);
  if (headerError) return headerMismatch(body.id, headerError, cors.headers);

  const requestId = request.headers.get("CF-Ray") || crypto.randomUUID();

  // Notifications never receive a JSON-RPC response.
  if (body.id === undefined) {
    if (protocolVersion === LEGACY_PROTOCOL_VERSION
      && body.method === "notifications/initialized") {
      return new Response(null, { status: 202, headers: cors.headers });
    }
    return new Response(null, { status: 202, headers: cors.headers });
  }

  if (body.method === "initialize") {
    if (protocolVersion !== LEGACY_PROTOCOL_VERSION || !isRecord(body.params)) {
      return rpcError(body.id, -32601, "Method not found", 404, cors.headers);
    }
    if (body.params.protocolVersion !== LEGACY_PROTOCOL_VERSION) {
      return unsupportedProtocolVersion(body.id, body.params.protocolVersion, cors.headers);
    }
    return jsonResponse({
      jsonrpc: "2.0",
      id: body.id,
      result: {
        protocolVersion: LEGACY_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: SERVER_INSTRUCTIONS,
      },
    }, 200, {
      ...cors.headers,
      "MCP-Protocol-Version": LEGACY_PROTOCOL_VERSION,
    });
  }

  if (body.method === "server/discover") {
    if (protocolVersion !== CURRENT_PROTOCOL_VERSION) {
      return rpcError(body.id, -32601, "Method not found", 404, cors.headers);
    }
    return jsonResponse({
      jsonrpc: "2.0",
      id: body.id,
      result: {
        resultType: "complete",
        supportedVersions: [CURRENT_PROTOCOL_VERSION, LEGACY_PROTOCOL_VERSION],
        capabilities: { tools: {} },
        _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO },
        instructions: SERVER_INSTRUCTIONS,
        ttlMs: 30000,
        cacheScope: "public",
      },
    }, 200, {
      ...cors.headers,
      "MCP-Protocol-Version": CURRENT_PROTOCOL_VERSION,
    });
  }

  if (body.method === "tools/list") {
    const result = protocolVersion === CURRENT_PROTOCOL_VERSION
      ? {
          resultType: "complete",
          tools: TOOLS,
          ttlMs: 30000,
          cacheScope: "public",
        }
      : { tools: TOOLS };
    return jsonResponse({
      jsonrpc: "2.0",
      id: body.id,
      result,
    }, 200, {
      ...cors.headers,
      "MCP-Protocol-Version": protocolVersion,
    });
  }

  if (body.method === "tools/call") {
    const params = isRecord(body.params) ? body.params : {};
    const name = params.name;
    if (typeof name !== "string") {
      return rpcError(body.id, -32602, "Tool name is required", 200, cors.headers);
    }
    const execution = await executeTool(name, params.arguments ?? {}, env, requestId);
    if (execution.error) {
      return rpcError(body.id, execution.error.code, execution.error.message, 200, cors.headers);
    }
    return jsonResponse({
      jsonrpc: "2.0",
      id: body.id,
      result: completeResult(execution.result, protocolVersion),
    }, 200, {
      ...cors.headers,
      "MCP-Protocol-Version": protocolVersion,
    });
  }

  return rpcError(body.id, -32601, "Method not found", 404, cors.headers);
}
