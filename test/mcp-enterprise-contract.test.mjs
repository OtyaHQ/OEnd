import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveVersionedApiRoute } from '../src/lib/api-gateway.mjs'
import { restrictedPublicAuthPath } from '../src/lib/public-auth-policy.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const handler = read('src/lib/mcp/otya-mcp.mjs')
const router = read('src/production-router.mjs')
const config = read('wrangler.toml')
const workflow = read('.github/workflows/mcp-foundation.yml')

test('production MCP stays disabled by default', () => {
  assert.match(config, /^OTYA_MCP_ENABLED = "false"$/m)
  assert.doesNotMatch(config, /^OTYA_MCP_ENABLED = "true"$/m)
})

test('protected MCP requests use the dedicated OID resource verifier', () => {
  assert.match(handler, /https:\/\/oid\/auth\/mcp\/verify/)
  assert.match(handler, /'x-otya-service': 'oend'/)
  assert.match(handler, /resource: MCP_RESOURCE/)
  assert.match(handler, /WWW-Authenticate/)
  assert.match(handler, /insufficient_scope/)
  assert.doesNotMatch(handler, /https:\/\/oid\/auth\/verify/)
})

test('the OEnd router mounts only the exact API-host MCP path', () => {
  assert.match(router, /host === API_HOST && url\.pathname === '\/mcp'/)
  assert.match(router, /return handleOtyaMcpRequest\(request, env\)/)
})

test('MCP Protected Resource Metadata is exposed at the RFC 9728 path', () => {
  assert.match(handler, /MCP_RESOURCE_METADATA_PATH = '\/\.well-known\/oauth-protected-resource\/mcp'/)
  assert.match(router, /url\.pathname === '\/\.well-known\/oauth-protected-resource\/mcp'/)
  assert.match(router, /handleOtyaMcpMetadataRequest\(request, env\)/)
})

test('tool calls resolve only from the fixed registry and require their scopes', () => {
  assert.match(handler, /const tool = MCP_TOOLS\.find\(candidate => candidate\.name === name\)/)
  assert.match(handler, /tool\.requiredScopes\.every\(scope => principal\.scopes\.has\(scope\)\)/)
  assert.match(handler, /requiredScopes: \['status:read'\]/)
  assert.doesNotMatch(handler, /name: '(?:admin|execute|database_query|cloudflare_manage|github_write|make_payment)'/)
})

test('authentication, rate limiting and audit failures do not fall back open', () => {
  assert.match(handler, /if \(!env\?\.AUTH\?\.fetch\) return \{ ok: false, status: 503/)
  assert.match(handler, /rate_limited_or_rate_limiter_unavailable/)
  assert.match(handler, /if \(!audited\)/)
  assert.match(handler, /mcp_audit_unavailable/)
})

test('audit schema is minimized and excludes caller payloads and credentials', () => {
  assert.match(handler, /INSERT INTO mcp_request_audit \(request_id, client_id, environment, protocol_version, rpc_method, tool_name, outcome, http_status\)/)
  assert.doesNotMatch(handler, /INSERT INTO mcp_request_audit[^\n]*(?:token|arguments|payload|email)/i)
})

test('CI is least-privilege and runs the complete MCP test set', () => {
  assert.match(workflow, /^permissions:\s*\n  contents: read$/m)
  assert.match(workflow, /node --test test\/mcp-\*\.test\.mjs/)
  assert.doesNotMatch(workflow, /wrangler deploy|cloudflare deploy/i)
})


test('the metadata proxy also uses the private OEnd service binding identity', () => {
  assert.match(handler, /OID_AUTHORIZATION_METADATA_PATH/)
  assert.match(handler, /'x-otya-service': 'oend'/)
  assert.match(handler, /metadata\.client_id_metadata_document_supported !== true/)
  for (const path of ['/auth/mcp/verify', '/auth/mcp/consent/context', '/auth/mcp/consent/respond']) {
    assert.equal(restrictedPublicAuthPath(path), true)
    assert.equal(resolveVersionedApiRoute('/v1' + path), null)
  }
  assert.match(read('src/entrypoint.mjs'), /dispatchLegacyPublicAuth\(request,runtimeEnv\.AUTH,serviceFetch\)/)
})


test('public status tool only probes shared identity and never probes owner AI', () => {
  const start = handler.indexOf('async function readPublicServiceStatus')
  const end = handler.indexOf('function visibleTools', start)
  const statusTool = handler.slice(start, end)
  assert.ok(start >= 0 && end > start)
  assert.match(statusTool, /probeService\(env\.AUTH, 'https:\/\/oid\/auth\/me'/)
  assert.doesNotMatch(statusTool, /AI_SUPPORT|owner_ai|https:\/\/o\/health/)
})


test('OID app-management and consent requests carry the private active-session proof from HttpOnly cookies', () => {
  assert.match(handler, /'x-otya-service': 'oend'/)
  const accountBff = read('src/app/api/account-session/[...path]/route.ts')
  assert.match(accountBff, /headers\.set\('x-otya-session-refresh', sessionRefresh\)/)
  const consentBff = read('src/app/api/mcp/consent/route.ts')
  assert.match(consentBff, /'x-otya-session-refresh': tokens\.refreshToken/)
  assert.match(consentBff, /existingRefresh && await accountSessionIsValid/)
})

