import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleOtyaMcpAuthorizationServerMetadataRequest, handleOtyaMcpMetadataRequest, handleOtyaMcpRequest } from '../src/lib/mcp/otya-mcp.mjs'

const productionRouter = readFileSync(new URL('../src/production-router.mjs', import.meta.url), 'utf8')

const protocolVersion = '2026-07-28'

function createEnv(options = {}) {
  const auditRows = []
  const principal = options.principal || {
    ok: true,
    token_type: 'mcp',
    resource: 'https://api.otya.site/mcp',
    client_id: 'dev_test_client',
    environment: 'development',
    scopes: ['status:read'],
    expires_at: Math.floor(Date.now() / 1000) + 300,
  }
  const env = {
    OTYA_MCP_ENABLED: options.enabled === false ? 'false' : 'true',
    AUTH: {
      async fetch(request) {
        const url = new URL(request.url)
        if (url.pathname === '/auth/mcp/verify') {
          if (options.authStatus) return new Response('{}', { status: options.authStatus })
          return Response.json(principal)
        }
        if (url.pathname === '/.well-known/oauth-authorization-server' && options.authMetadata) {
          return new Response(JSON.stringify(options.authMetadata), {
            headers: { 'Content-Type': options.authMetadataContentType || 'application/json' },
          })
        }
        if (url.pathname === '/auth/me') return new Response(null, { status: 401 })
        return new Response('{}', { status: 404 })
      },
    },
    AI_SUPPORT: {
      async fetch() {
        return Response.json({ ok: true })
      },
    },
    RATE_LIMITER: {
      async limit() {
        return { success: true }
      },
    },
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              async run() {
                auditRows.push({ sql, values })
                return { success: true }
              },
            }
          },
        }
      },
    },
  }
  return { env, auditRows }
}

function makeRequest(method, params, headers = {}, id = 'request-1', metaOverrides = {}) {
  const meta = {
    'io.modelcontextprotocol/protocolVersion': protocolVersion,
    'io.modelcontextprotocol/clientInfo': { name: 'test-client', version: '1.0.0' },
    'io.modelcontextprotocol/clientCapabilities': {},
    ...metaOverrides,
  }
  const body = {
    jsonrpc: '2.0',
    id,
    method,
    params: { ...params, _meta: meta },
  }
  const requestHeaders = {
    Authorization: 'Bearer test-mcp-access-token',
    Accept: 'application/json, text/event-stream',
    'Content-Type': 'application/json',
    'MCP-Protocol-Version': protocolVersion,
    'Mcp-Method': method,
    ...headers,
  }
  if (method === 'tools/call' && typeof params.name === 'string' && !('Mcp-Name' in headers)) {
    requestHeaders['Mcp-Name'] = params.name
  }
  return new Request('https://api.otya.site/mcp', {
    method: 'POST',
    headers: requestHeaders,
    body: JSON.stringify(body),
  })
}

test('MCP endpoint stays disabled until the explicit feature flag is enabled', async () => {
  const { env } = createEnv({ enabled: false })
  const response = await handleOtyaMcpRequest(makeRequest('server/discover', {}), env)
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: 'mcp_disabled' })
})

test('MCP endpoint rejects GET and exposes only the POST transport', async () => {
  const { env } = createEnv()
  const response = await handleOtyaMcpRequest(new Request('https://api.otya.site/mcp'), env)
  assert.equal(response.status, 405)
  assert.equal(response.headers.get('allow'), 'POST, OPTIONS')
})

test('MCP requires a verified OID-issued resource-bound MCP token', async () => {
  const { env } = createEnv({ authStatus: 401 })
  const response = await handleOtyaMcpRequest(makeRequest('server/discover', {}), env)
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'unauthorized' })
  assert.match(response.headers.get('www-authenticate'), /Bearer/)
  assert.match(response.headers.get('www-authenticate'), /resource_metadata="https:\/\/api\.otya\.site\/.well-known\/oauth-protected-resource\/mcp"/)
  assert.match(response.headers.get('www-authenticate'), /scope="status:read"/)
})

test('server/discover advertises the current stateless protocol and Otya tool capability', async () => {
  const { env, auditRows } = createEnv()
  const response = await handleOtyaMcpRequest(makeRequest('server/discover', {}), env)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.deepEqual(body.result.supportedVersions, [protocolVersion])
  assert.deepEqual(body.result.capabilities, { tools: { listChanged: false } })
  assert.equal(body.result._meta['io.modelcontextprotocol/serverInfo'].name, 'otya-cloud-connector')
  assert.equal(body.result._meta['io.modelcontextprotocol/serverInfo'].title, 'Otya Cloud Connector')
  assert.equal(auditRows.length, 1)
  assert.equal(auditRows[0].values[5], null)
})

test('tools/list filters the catalogue by the OID-granted scopes', async () => {
  const { env } = createEnv()
  const allowed = await handleOtyaMcpRequest(makeRequest('tools/list', {}), env)
  const allowedBody = await allowed.json()
  assert.deepEqual(allowedBody.result.tools.map(tool => tool.name), ['otya_public_service_status'])

  const { env: limitedEnv } = createEnv({
    principal: {
      ok: true,
      token_type: 'mcp',
      resource: 'https://api.otya.site/mcp',
      client_id: 'dev_limited_client',
      environment: 'development',
      scopes: [],
      expires_at: Math.floor(Date.now() / 1000) + 300,
    },
  })
  const limited = await handleOtyaMcpRequest(makeRequest('tools/list', {}), limitedEnv)
  assert.deepEqual((await limited.json()).result.tools, [])
})



test('OID Authorization Server Metadata is proxied only after issuer and endpoint validation', async () => {
  const metadata = {
    issuer: 'https://api.otya.site',
    authorization_endpoint: 'https://api.otya.site/v1/auth/mcp/authorize',
    token_endpoint: 'https://api.otya.site/v1/auth/mcp/token',
    revocation_endpoint: 'https://api.otya.site/v1/auth/mcp/revoke',
    code_challenge_methods_supported: ['S256'],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    authorization_response_iss_parameter_supported: true,
    client_id_metadata_document_supported: true,
    token_endpoint_auth_methods_supported: ['none'],
  }
  const { env } = createEnv({ authMetadata: metadata })
  const response = await handleOtyaMcpAuthorizationServerMetadataRequest(
    new Request('https://api.otya.site/.well-known/oauth-authorization-server'),
    env,
  )
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), metadata)
})

test('OID Authorization Server Metadata proxy fails closed on mismatched issuer metadata', async () => {
  const { env } = createEnv({ authMetadata: { issuer: 'https://wrong.example' } })
  const response = await handleOtyaMcpAuthorizationServerMetadataRequest(
    new Request('https://api.otya.site/.well-known/oauth-authorization-server'),
    env,
  )
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: 'mcp_authorization_server_unavailable' })
})


test('OID Authorization Server Metadata proxy rejects non-JSON responses', async () => {
  const { env } = createEnv({
    authMetadata: { issuer: 'https://api.otya.site' },
    authMetadataContentType: 'text/html',
  })
  const response = await handleOtyaMcpAuthorizationServerMetadataRequest(
    new Request('https://api.otya.site/.well-known/oauth-authorization-server'),
    env,
  )
  assert.equal(response.status, 503)
})

test('OID Authorization Server Metadata proxy requires authorization-code, refresh and S256 support', async () => {
  const metadata = {
    issuer: 'https://api.otya.site',
    authorization_endpoint: 'https://api.otya.site/v1/auth/mcp/authorize',
    token_endpoint: 'https://api.otya.site/v1/auth/mcp/token',
    revocation_endpoint: 'https://api.otya.site/v1/auth/mcp/revoke',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  }
  const { env } = createEnv({ authMetadata: { ...metadata, grant_types_supported: ['authorization_code'] } })
  const response = await handleOtyaMcpAuthorizationServerMetadataRequest(
    new Request('https://api.otya.site/.well-known/oauth-authorization-server'),
    env,
  )
  assert.equal(response.status, 503)
})

test('MCP Protected Resource Metadata advertises the exact resource, OID issuer and minimal scopes', async () => {
  const { env } = createEnv()
  const response = handleOtyaMcpMetadataRequest(new Request('https://api.otya.site/.well-known/oauth-protected-resource/mcp'), env)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'public, max-age=300')
  assert.deepEqual(await response.json(), {
    resource: 'https://api.otya.site/mcp',
    authorization_servers: ['https://api.otya.site'],
    scopes_supported: ['status:read'],
    bearer_methods_supported: ['header'],
  })
})

test('MCP Protected Resource Metadata is disabled with the connector and GET-only', async () => {
  const { env } = createEnv({ enabled: false })
  const disabled = handleOtyaMcpMetadataRequest(new Request('https://api.otya.site/.well-known/oauth-protected-resource/mcp'), env)
  assert.equal(disabled.status, 503)
  const { env: enabledEnv } = createEnv()
  const method = handleOtyaMcpMetadataRequest(new Request('https://api.otya.site/.well-known/oauth-protected-resource/mcp', { method: 'POST' }), enabledEnv)
  assert.equal(method.status, 405)
  assert.equal(method.headers.get('allow'), 'GET')
})

test('MCP accepts omitted clientInfo because it is optional in protocol 2026-07-28', async () => {
  const { env } = createEnv()
  const response = await handleOtyaMcpRequest(makeRequest('server/discover', {}, {}, 'request-optional-client', {
    'io.modelcontextprotocol/clientInfo': undefined,
  }), env)
  assert.equal(response.status, 200)
})

test('MCP rejects malformed optional clientInfo with Invalid params', async () => {
  const { env } = createEnv()
  const response = await handleOtyaMcpRequest(makeRequest('server/discover', {}, {}, 'request-invalid-client', {
    'io.modelcontextprotocol/clientInfo': 'untrusted-string',
  }), env)
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, -32602)
})

test('MCP rejects fractional JSON-RPC numeric request IDs', async () => {
  const { env } = createEnv()
  const request = makeRequest('server/discover', {})
  const body = await request.json()
  body.id = 1.5
  const response = await handleOtyaMcpRequest(new Request(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify(body),
  }), env)
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, -32600)
})

test('MCP returns a 403 scope challenge for a known tool outside the granted scope', async () => {
  const { env, auditRows } = createEnv({
    principal: {
      ok: true,
      token_type: 'mcp',
      resource: 'https://api.otya.site/mcp',
      client_id: 'dev_limited_client',
      environment: 'development',
      scopes: [],
      expires_at: Math.floor(Date.now() / 1000) + 300,
    },
  })
  const response = await handleOtyaMcpRequest(makeRequest('tools/call', {
    name: 'otya_public_service_status',
    arguments: {},
  }), env)
  assert.equal(response.status, 403)
  assert.equal((await response.json()).error.code, -32602)
  assert.match(response.headers.get('www-authenticate'), /error="insufficient_scope"/)
  assert.match(response.headers.get('www-authenticate'), /scope="status:read"/)
  assert.equal(auditRows[0].values[7], 403)
})

test('tools/call executes the read-only public status tool and writes a redacted audit row', async () => {
  const { env, auditRows } = createEnv()
  const response = await handleOtyaMcpRequest(makeRequest('tools/call', {
    name: 'otya_public_service_status',
    arguments: {},
  }), env)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.result.isError, false)
  assert.equal(body.result.structuredContent.status, 'operational')
  assert.deepEqual(body.result.structuredContent.components, {
    identity: 'operational',
  })
  assert.equal(body.result.structuredContent.status, 'operational')
  assert.equal(auditRows.length, 1)
  assert.equal(auditRows[0].values[4], 'tools/call')
  assert.equal(auditRows[0].values[5], 'otya_public_service_status')
  assert.equal(JSON.stringify(auditRows).includes('test-mcp-access-token'), false)
  assert.equal(JSON.stringify(auditRows).includes('arguments'), false)
})


test('public status tool never probes private O or O Admin services', async () => {
  const { env } = createEnv()
  let privateOwnerProbeCalled = false
  env.AI_SUPPORT.fetch = async () => {
    privateOwnerProbeCalled = true
    return Response.json({ ok: true })
  }
  const response = await handleOtyaMcpRequest(makeRequest('tools/call', {
    name: 'otya_public_service_status',
    arguments: {},
  }), env)
  assert.equal(response.status, 200)
  const data = (await response.json()).result.structuredContent
  assert.deepEqual(Object.keys(data.components), ['identity'])
  assert.equal(privateOwnerProbeCalled, false)
})
test('tools/call requires the MCP name header to match the JSON-RPC tool name', async () => {
  const { env, auditRows } = createEnv()
  const response = await handleOtyaMcpRequest(makeRequest('tools/call', {
    name: 'otya_public_service_status',
    arguments: {},
  }, { 'Mcp-Name': 'different-tool' }), env)
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, -32020)
  assert.equal(auditRows.length, 0)
})

test('MCP rejects a matching but unsupported protocol version with the supported-version error', async () => {
  const { env } = createEnv()
  const request = makeRequest('server/discover', {})
  const body = await request.json()
  body.params._meta['io.modelcontextprotocol/protocolVersion'] = '2025-11-25'
  const headers = new Headers(request.headers)
  headers.set('MCP-Protocol-Version', '2025-11-25')
  const unsupported = new Request(request.url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  const response = await handleOtyaMcpRequest(unsupported, env)
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, -32022)
})

test('MCP rejects an unapproved Origin before calling OID', async () => {
  let authCalled = false
  const { env } = createEnv()
  env.AUTH.fetch = async () => {
    authCalled = true
    return Response.json({})
  }
  const response = await handleOtyaMcpRequest(makeRequest('server/discover', {}, { Origin: 'https://untrusted.example' }), env)
  assert.equal(response.status, 403)
  assert.equal(authCalled, false)
})

test('MCP fails closed when its D1 audit table is unavailable', async () => {
  const { env } = createEnv()
  env.DB.prepare = () => {
    throw new Error('table missing')
  }
  const response = await handleOtyaMcpRequest(makeRequest('tools/list', {}), env)
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: 'mcp_audit_unavailable' })
})

test('MCP enforces a bounded JSON request body', async () => {
  const { env } = createEnv()
  const request = new Request('https://api.otya.site/mcp', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-mcp-access-token',
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': protocolVersion,
      'Mcp-Method': 'tools/list',
    },
    body: JSON.stringify({ oversized: 'x'.repeat(70 * 1024) }),
  })
  const response = await handleOtyaMcpRequest(request, env)
  assert.equal(response.status, 413)
  assert.deepEqual(await response.json(), { error: 'request_too_large' })
})

test('MCP route is mounted only on the canonical OEnd API host and exact /mcp path', () => {
  assert.match(productionRouter, /import \{ handleOtyaMcpAuthorizationServerMetadataRequest, handleOtyaMcpMetadataRequest, handleOtyaMcpRequest \} from '\.\/lib\/mcp\/otya-mcp\.mjs'/)
  assert.match(productionRouter, /host === API_HOST && url\.pathname === '\/\.well-known\/oauth-authorization-server'[\s\S]*handleOtyaMcpAuthorizationServerMetadataRequest\(request, env\)/)
  assert.match(productionRouter, /host === API_HOST && url\.pathname === '\/\.well-known\/oauth-protected-resource\/mcp'[\s\S]*handleOtyaMcpMetadataRequest\(request, env\)/)
  assert.match(productionRouter, /host === API_HOST && url\.pathname === '\/mcp'[\s\S]*handleOtyaMcpRequest\(request, env\)/)
})

test('public MCP rejects an over-quota request before consuming its body or calling OID', async () => {
  const { env } = createEnv()
  const keys = []
  let calls = 0
  env.RATE_LIMITER.limit = async ({ key }) => { keys.push(key); return { success: false } }
  env.AUTH.fetch = async () => { calls++; throw new Error('unexpected') }
  const request = makeRequest('tools/list', {}, { 'CF-Connecting-IP': '192.0.2.1', Origin: 'https://otya.site' })
  const response = await handleOtyaMcpRequest(request, env)
  assert.equal(response.status, 429)
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://otya.site')
  assert.equal(request.bodyUsed, false)
  assert.deepEqual(keys, ['mcp-ip:192.0.2.1'])
  assert.equal(calls, 0)
})

test('public MCP rejects malformed UTF-8 and never reflects a malformed JSON-RPC ID', async () => {
  const { env } = createEnv()
  const template = makeRequest('tools/list', {}, { Origin: 'https://otya.site' })
  const malformed = new Request(template.url, { method: 'POST', headers: template.headers, body: new Uint8Array([0xc3, 0x28]) })
  const parsed = await handleOtyaMcpRequest(malformed, env)
  assert.equal(parsed.status, 400)
  assert.equal(parsed.headers.get('access-control-allow-origin'), 'https://otya.site')
  assert.equal((await parsed.json()).error.code, -32700)
  const invalid = await handleOtyaMcpRequest(makeRequest('tools/list', {}, {}, { private: 'not-a-valid-id' }), env)
  assert.equal((await invalid.json()).id, null)
})

test('public MCP audit rows store fixed method and tool identifiers, never rejected caller text', async () => {
  const { env, auditRows } = createEnv()
  const callerText = 'unapproved-credential-like-text'
  const unknown = await handleOtyaMcpRequest(makeRequest(callerText, {}), env)
  assert.equal(unknown.status, 404)
  const tool = await handleOtyaMcpRequest(makeRequest('tools/call', { name: callerText, arguments: {} }), env)
  assert.equal(tool.status, 400)
  assert.equal(auditRows.length, 2)
  assert.equal(auditRows[0].values[4], 'unsupported')
  assert.equal(auditRows[1].values[5], null)
  assert.equal(JSON.stringify(auditRows).includes(callerText), false)
})

test('OID bearer verifier forbids redirects and rejects an oversized assertion', async () => {
  const { env, auditRows } = createEnv()
  env.AUTH.fetch = async request => {
    assert.equal(request.redirect, 'manual')
    return new Response(JSON.stringify({ extra: 'x'.repeat(17 * 1024) }), { headers: { 'Content-Type': 'application/json' } })
  }
  const response = await handleOtyaMcpRequest(makeRequest('tools/list', {}), env)
  assert.equal(response.status, 401)
  assert.equal(auditRows.length, 0)
})

test('MCP rejects unsafe URL-like client assertions without accepting an arbitrary identity', async () => {
  for (const clientId of ['http://developer.example/client.json','https://developer.example/client?secret=x','https://user:pass@developer.example/client.json','https://developer.example/client#fragment','https://127.0.0.1/metadata','https://hostname.internal/metadata']) {
    const { env } = createEnv({principal:{ ok:true,token_type:'mcp',resource:'https://api.otya.site/mcp',client_id:clientId,environment:'development',scopes:['status:read'],expires_at:Math.floor(Date.now()/1000)+300 }})
    assert.equal((await handleOtyaMcpRequest(makeRequest('tools/list',{}),env)).status,401)
  }
})
