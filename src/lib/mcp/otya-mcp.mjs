const MCP_PROTOCOL_VERSION = '2026-07-28'
const MCP_RESOURCE = 'https://api.otya.site/mcp'
const MCP_RESOURCE_METADATA_PATH = '/.well-known/oauth-protected-resource/mcp'
const MCP_RESOURCE_METADATA = 'https://api.otya.site' + MCP_RESOURCE_METADATA_PATH
const MCP_AUTHORIZATION_SERVER = 'https://api.otya.site'
const MCP_BODY_LIMIT = 64 * 1024
const MCP_SERVER_INFO = Object.freeze({
  name: 'otya-cloud-connector',
  title: 'Otya Cloud Connector',
  version: '0.1.0',
  description: 'The official Otya developer connector for approved, scope-limited integrations across Otya services.',
  websiteUrl: 'https://otya.site',
})
const DEFAULT_ALLOWED_ORIGINS = new Set([
  'https://chatgpt.com',
  'https://chat.openai.com',
  'https://otya.site',
  'https://space.otya.site',
  'https://omy.otya.site',
])

const MCP_TOOLS = Object.freeze([
  {
    name: 'otya_public_service_status',
    title: 'Otya public service status',
    description: 'Read the public operational status of Otya identity and the O service. Returns operational or degraded states only; it does not expose account data, private infrastructure details, or administrative controls.',
    requiredScopes: ['status:read'],
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    invoke: readPublicServiceStatus,
  },
])

function isRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  })
}

function rpcError(id, code, message, data, status = 400, headers = {}) {
  const error = { code, message }
  if (data !== undefined) error.data = data
  return jsonResponse({ jsonrpc: '2.0', id: id ?? null, error }, status, headers)
}

function allowedOrigins(env) {
  const configured = typeof env?.OTYA_MCP_ALLOWED_ORIGINS === 'string'
    ? env.OTYA_MCP_ALLOWED_ORIGINS.split(',').map(value => value.trim()).filter(Boolean)
    : []
  return configured.length ? new Set(configured) : DEFAULT_ALLOWED_ORIGINS
}

function originHeaders(origin) {
  if (!origin) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Expose-Headers': 'X-Otya-Request-Id, WWW-Authenticate',
    'Vary': 'Origin',
  }
}

function withOrigin(response, origin) {
  if (!origin) return response
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(originHeaders(origin))) headers.set(name, value)
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

function correlationId(request) {
  const ray = request.headers.get('CF-Ray') || ''
  if (/^[a-f0-9]{16,32}(?:-[a-z0-9]+)?$/i.test(ray)) return ray
  return crypto.randomUUID()
}

async function readRequestBody(request) {
  const declaredLength = Number(request.headers.get('Content-Length') || 0)
  if (declaredLength > MCP_BODY_LIMIT) return { error: 'too_large' }
  if (!request.body) return { error: 'empty' }

  const reader = request.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) break
      size += part.value.byteLength
      if (size > MCP_BODY_LIMIT) {
        await reader.cancel()
        return { error: 'too_large' }
      }
      chunks.push(part.value)
    }
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return { value: JSON.parse(new TextDecoder().decode(bytes)) }
  } catch {
    return { error: 'invalid_json' }
  }
}

function validClientMeta(params) {
  if (!isRecord(params) || !isRecord(params._meta)) return false
  const meta = params._meta
  const clientInfo = meta['io.modelcontextprotocol/clientInfo']
  const clientInfoValid = clientInfo === undefined
    || (
      isRecord(clientInfo)
      && typeof clientInfo.name === 'string'
      && clientInfo.name.length > 0
      && typeof clientInfo.version === 'string'
      && clientInfo.version.length > 0
    )
  return typeof meta['io.modelcontextprotocol/protocolVersion'] === 'string'
    && clientInfoValid
    && isRecord(meta['io.modelcontextprotocol/clientCapabilities'])
}

function validRpcRequest(message) {
  return isRecord(message)
    && message.jsonrpc === '2.0'
    && (typeof message.id === 'string' || (typeof message.id === 'number' && Number.isSafeInteger(message.id)))
    && typeof message.method === 'string'
    && message.method.length > 0
    && isRecord(message.params)
}

function acceptsMcpContentType(request) {
  const contentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()
  const accept = (request.headers.get('Accept') || '')
    .split(',')
    .map(value => value.split(';')[0].trim().toLowerCase())
  return contentType === 'application/json'
    && accept.includes('application/json')
    && accept.includes('text/event-stream')
}

const OID_AUTHORIZATION_METADATA_PATH = '/.well-known/oauth-authorization-server'
const OID_AUTHORIZATION_ENDPOINT = MCP_AUTHORIZATION_SERVER + '/v1/auth/mcp/authorize'
const OID_TOKEN_ENDPOINT = MCP_AUTHORIZATION_SERVER + '/v1/auth/mcp/token'
const OID_REVOCATION_ENDPOINT = MCP_AUTHORIZATION_SERVER + '/v1/auth/mcp/revoke'

export async function handleOtyaMcpAuthorizationServerMetadataRequest(request, env) {
  if (env?.OTYA_MCP_ENABLED !== 'true') {
    return jsonResponse({ error: 'mcp_disabled' }, 503)
  }
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })
  }
  if (!env?.AUTH?.fetch) {
    return jsonResponse({ error: 'mcp_authorization_server_unavailable' }, 503)
  }

  let response
  try {
    response = await env.AUTH.fetch(new Request('https://oid' + OID_AUTHORIZATION_METADATA_PATH, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'x-otya-service': 'oend',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    }))
  } catch {
    return jsonResponse({ error: 'mcp_authorization_server_unavailable' }, 503)
  }
  const contentType = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()
  if (!response.ok || response.status >= 300 || contentType !== 'application/json') {
    try { await response.body?.cancel() } catch {}
    return jsonResponse({ error: 'mcp_authorization_server_unavailable' }, 503)
  }
  const declaredLength = Number(response.headers.get('Content-Length') || 0)
  if (Number.isFinite(declaredLength) && declaredLength > 16 * 1024) {
    try { await response.body?.cancel() } catch {}
    return jsonResponse({ error: 'mcp_authorization_server_unavailable' }, 503)
  }

  const raw = await response.text().catch(() => '')
  if (new TextEncoder().encode(raw).byteLength > 16 * 1024) {
    return jsonResponse({ error: 'mcp_authorization_server_unavailable' }, 503)
  }
  let metadata
  try { metadata = JSON.parse(raw) } catch {}
  if (!isRecord(metadata)
    || metadata.issuer !== MCP_AUTHORIZATION_SERVER
    || metadata.authorization_endpoint !== OID_AUTHORIZATION_ENDPOINT
    || metadata.token_endpoint !== OID_TOKEN_ENDPOINT
    || metadata.revocation_endpoint !== OID_REVOCATION_ENDPOINT
    || !Array.isArray(metadata.response_types_supported)
    || !metadata.response_types_supported.includes('code')
    || !Array.isArray(metadata.grant_types_supported)
    || !metadata.grant_types_supported.includes('authorization_code')
    || !metadata.grant_types_supported.includes('refresh_token')
    || !Array.isArray(metadata.code_challenge_methods_supported)
    || !metadata.code_challenge_methods_supported.includes('S256')
    || metadata.authorization_response_iss_parameter_supported !== true
    || metadata.client_id_metadata_document_supported !== true
    || !Array.isArray(metadata.token_endpoint_auth_methods_supported)
    || !metadata.token_endpoint_auth_methods_supported.includes('none')) {
    return jsonResponse({ error: 'mcp_authorization_server_unavailable' }, 503)
  }

  return jsonResponse(metadata, 200, { 'Cache-Control': 'public, max-age=300' })
}

export function handleOtyaMcpMetadataRequest(request, env) {
  if (env?.OTYA_MCP_ENABLED !== 'true') {
    return jsonResponse({ error: 'mcp_disabled' }, 503)
  }
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })
  }
  return jsonResponse({
    resource: MCP_RESOURCE,
    authorization_servers: [MCP_AUTHORIZATION_SERVER],
    scopes_supported: ['status:read'],
    bearer_methods_supported: ['header'],
  }, 200, { 'Cache-Control': 'public, max-age=300' })
}

function authorizationChallenge(scope = 'status:read', error = '') {
  const parameters = []
  if (error) parameters.push(`error="${error}"`)
  if (scope) parameters.push(`scope="${scope}"`)
  parameters.push(`resource_metadata="${MCP_RESOURCE_METADATA}"`)
  return 'Bearer ' + parameters.join(', ')
}

async function verifyMcpBearerToken(request, env) {
  const authorization = request.headers.get('Authorization') || ''
  if (!authorization.startsWith('Bearer ')) return { ok: false, status: 401, error: 'unauthorized' }
  const token = authorization.slice(7).trim()
  if (!token || token.length > 8192 || /[\r\n]/.test(token)) {
    return { ok: false, status: 401, error: 'unauthorized' }
  }
  if (!env?.AUTH?.fetch) return { ok: false, status: 503, error: 'mcp_auth_unavailable' }

  let response
  try {
    response = await env.AUTH.fetch(new Request('https://oid/auth/mcp/verify', {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-otya-service': 'oend',
      },
      body: JSON.stringify({ resource: MCP_RESOURCE }),
      signal: AbortSignal.timeout(5000),
    }))
  } catch {
    return { ok: false, status: 503, error: 'mcp_auth_unavailable' }
  }

  if (response.status === 401 || response.status === 403) {
    return { ok: false, status: 401, error: 'unauthorized' }
  }
  if (response.status === 404 || !response.ok) {
    try { await response.body?.cancel() } catch {}
    return { ok: false, status: 503, error: 'mcp_auth_unavailable' }
  }

  const assertion = await response.json().catch(() => null)
  const now = Math.floor(Date.now() / 1000)
  if (!isRecord(assertion)
    || assertion.ok !== true
    || assertion.token_type !== 'mcp'
    || assertion.resource !== MCP_RESOURCE
    || typeof assertion.client_id !== 'string'
    || !/^[A-Za-z0-9._:-]{1,128}$/.test(assertion.client_id)
    || !['development', 'production'].includes(assertion.environment)
    || !Array.isArray(assertion.scopes)
    || !assertion.scopes.every(scope => typeof scope === 'string' && scope.length > 0 && scope.length <= 128)
    || typeof assertion.expires_at !== 'number'
    || !Number.isFinite(assertion.expires_at)
    || assertion.expires_at <= now) {
    return { ok: false, status: 401, error: 'unauthorized' }
  }

  return {
    ok: true,
    principal: {
      clientId: assertion.client_id,
      environment: assertion.environment,
      scopes: new Set(assertion.scopes),
    },
  }
}

async function applyIpRateLimit(env, request) {
  if (!env?.RATE_LIMITER?.limit) return false
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  try {
    const result = await env.RATE_LIMITER.limit({ key: 'mcp-ip:' + ip })
    return result?.success === true
  } catch {
    return false
  }
}

async function applyClientRateLimit(env, principal) {
  if (!env?.RATE_LIMITER?.limit) return false
  try {
    const result = await env.RATE_LIMITER.limit({ key: 'mcp-client:' + principal.clientId })
    return result?.success === true
  } catch {
    return false
  }
}

async function writeMcpAudit(env, event) {
  if (!env?.DB?.prepare) return false
  try {
    await env.DB.prepare(
      'INSERT INTO mcp_request_audit (request_id, client_id, environment, protocol_version, rpc_method, tool_name, outcome, http_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(
      event.requestId,
      event.clientId,
      event.environment,
      event.protocolVersion,
      event.method,
      event.toolName || null,
      event.outcome,
      event.httpStatus,
    ).run()
    return true
  } catch {
    return false
  }
}

async function probeService(binding, url, healthyStatuses, requireOkBody = false) {
  if (!binding?.fetch) return false
  try {
    const response = await binding.fetch(new Request(url, {
      method: 'GET',
      signal: AbortSignal.timeout(4000),
    }))
    if (!healthyStatuses.has(response.status)) {
      try { await response.body?.cancel() } catch {}
      return false
    }
    if (!requireOkBody) {
      try { await response.body?.cancel() } catch {}
      return true
    }
    const body = await response.json().catch(() => null)
    return body?.ok === true
  } catch {
    return false
  }
}

async function readPublicServiceStatus(env) {
  const [identityOk, ownerAiOk] = await Promise.all([
    probeService(env.AUTH, 'https://oid/auth/me', new Set([401])),
    probeService(env.AI_SUPPORT, 'https://o/health', new Set([200]), true),
  ])
  const components = {
    identity: identityOk ? 'operational' : 'degraded',
    owner_ai: ownerAiOk ? 'operational' : 'degraded',
  }
  return {
    status: Object.values(components).every(value => value === 'operational') ? 'operational' : 'degraded',
    components,
    checkedAt: new Date().toISOString(),
  }
}

function visibleTools(principal) {
  return MCP_TOOLS
    .filter(tool => tool.requiredScopes.every(scope => principal.scopes.has(scope)))
    .map(tool => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations,
    }))
    .sort((left, right) => left.name.localeCompare(right.name))
}

function serverMeta() {
  return { 'io.modelcontextprotocol/serverInfo': MCP_SERVER_INFO }
}

function jsonRpcResult(id, result, status = 200, headers = {}) {
  return jsonResponse({ jsonrpc: '2.0', id, result }, status, headers)
}

async function dispatchRpc(message, principal, env) {
  const id = message.id
  const params = message.params || {}

  if (message.method === 'server/discover') {
    return jsonRpcResult(id, {
      resultType: 'complete',
      supportedVersions: [MCP_PROTOCOL_VERSION],
      capabilities: { tools: { listChanged: false } },
      _meta: serverMeta(),
      instructions: 'Otya Cloud Connector is the scoped developer interface to approved Otya services. Available tools depend on the OID-issued grant. Private O Admin capabilities are not exposed here.',
      ttlMs: 60000,
      cacheScope: 'private',
    })
  }

  if (message.method === 'ping') {
    return jsonRpcResult(id, { resultType: 'complete', _meta: serverMeta() })
  }

  if (message.method === 'tools/list') {
    if (params.cursor !== undefined) {
      return rpcError(id, -32602, 'Pagination cursor is not supported.')
    }
    return jsonRpcResult(id, {
      resultType: 'complete',
      tools: visibleTools(principal),
      ttlMs: 30000,
      cacheScope: 'private',
      _meta: serverMeta(),
    })
  }

  if (message.method === 'tools/call') {
    const name = typeof params.name === 'string' ? params.name : ''
    const tool = MCP_TOOLS.find(candidate => candidate.name === name)
    if (!tool) {
      return rpcError(id, -32602, 'Tool is not available.')
    }
    if (!tool.requiredScopes.every(scope => principal.scopes.has(scope))) {
      const requiredScopes = tool.requiredScopes.join(' ')
      return rpcError(
        id,
        -32602,
        'Insufficient scope for this tool.',
        { requiredScopes: tool.requiredScopes },
        403,
        { 'WWW-Authenticate': authorizationChallenge(requiredScopes, 'insufficient_scope') },
      )
    }
    const args = params.arguments === undefined ? {} : params.arguments
    if (!isRecord(args) || Object.keys(args).length !== 0) {
      return rpcError(id, -32602, 'Invalid tool arguments.')
    }
    try {
      const data = await tool.invoke(env)
      return jsonRpcResult(id, {
        resultType: 'complete',
        content: [{ type: 'text', text: JSON.stringify(data) }],
        structuredContent: data,
        isError: false,
        _meta: serverMeta(),
      })
    } catch {
      return jsonRpcResult(id, {
        resultType: 'complete',
        content: [{ type: 'text', text: 'The requested Otya service status is temporarily unavailable.' }],
        isError: true,
        _meta: serverMeta(),
      })
    }
  }

  return rpcError(id, -32601, 'Method not found.', undefined, 404)
}

function parseTransportError(request, message, status = 400) {
  return rpcError(message?.id, -32020, 'MCP request headers are missing or do not match the request body.', {
    requestId: correlationId(request),
  }, status)
}

export async function handleOtyaMcpRequest(request, env) {
  if (env?.OTYA_MCP_ENABLED !== 'true') {
    return jsonResponse({ error: 'mcp_disabled' }, 503)
  }

  const origin = request.headers.get('Origin') || ''
  const cors = originHeaders(origin)
  if (origin && !allowedOrigins(env).has(origin)) {
    return jsonResponse({ error: 'origin_not_allowed' }, 403)
  }

  if (request.method === 'OPTIONS') {
    const requestedMethod = (request.headers.get('Access-Control-Request-Method') || '').toUpperCase()
    if (requestedMethod !== 'POST') return jsonResponse({ error: 'cors_method_not_allowed' }, 403)
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name',
        'Access-Control-Max-Age': '600',
        'Cache-Control': 'no-store',
      },
    })
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'POST, OPTIONS' })
  }
  if (!acceptsMcpContentType(request)) {
    return jsonResponse({ error: 'unsupported_content_type_or_accept' }, 415)
  }

  const body = await readRequestBody(request)
  if (body.error === 'too_large') return jsonResponse({ error: 'request_too_large' }, 413)
  if (body.error === 'empty' || body.error === 'invalid_json') {
    return rpcError(null, -32700, 'Parse error.', undefined, 400)
  }

  const message = body.value
  if (!validRpcRequest(message)) {
    return rpcError(message?.id, -32600, 'Invalid JSON-RPC request.', undefined, 400, cors)
  }
  if (!validClientMeta(message.params)) {
    return withOrigin(rpcError(message.id, -32602, 'Required MCP request metadata is missing or invalid.', undefined, 400), origin)
  }

  const params = message.params
  const requestedVersion = params._meta['io.modelcontextprotocol/protocolVersion']
  const versionHeader = request.headers.get('MCP-Protocol-Version') || ''
  const methodHeader = request.headers.get('Mcp-Method') || ''
  if (!versionHeader
    || versionHeader !== requestedVersion
    || methodHeader !== message.method) {
    return withOrigin(parseTransportError(request, message), origin)
  }
  if (requestedVersion !== MCP_PROTOCOL_VERSION) {
    return withOrigin(rpcError(message.id, -32022, 'Unsupported protocol version.', {
      supported: [MCP_PROTOCOL_VERSION],
      requested: requestedVersion,
    }, 400), origin)
  }

  let toolName = ''
  if (message.method === 'tools/call') {
    toolName = typeof params.name === 'string' ? params.name : ''
    const nameHeader = request.headers.get('Mcp-Name') || ''
    if (!toolName || nameHeader !== toolName) {
      return withOrigin(parseTransportError(request, message), origin)
    }
  }

  if (!await applyIpRateLimit(env, request)) {
    return withOrigin(jsonResponse({ error: 'rate_limited_or_rate_limiter_unavailable' }, 429), origin)
  }

  const auth = await verifyMcpBearerToken(request, env)
  if (!auth.ok) {
    const headers = auth.status === 401
      ? { 'WWW-Authenticate': authorizationChallenge() }
      : {}
    return withOrigin(jsonResponse({ error: auth.error }, auth.status, headers), origin)
  }

  const principal = auth.principal
  if (!await applyClientRateLimit(env, principal)) {
    return withOrigin(jsonResponse({ error: 'rate_limited_or_rate_limiter_unavailable' }, 429), origin)
  }

  const requestId = correlationId(request)
  let response = await dispatchRpc(message, principal, env)
  const outcome = response.status >= 200 && response.status < 300 ? 'completed' : 'rejected'
  const audited = await writeMcpAudit(env, {
    requestId,
    clientId: principal.clientId,
    environment: principal.environment,
    protocolVersion: requestedVersion,
    method: message.method,
    toolName,
    outcome,
    httpStatus: response.status,
  })
  if (!audited) {
    response = jsonResponse({ error: 'mcp_audit_unavailable' }, 503)
  }

  return withOrigin(response, origin)
}
