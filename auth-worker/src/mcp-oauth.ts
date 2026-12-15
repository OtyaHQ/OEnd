import { verifyJwt } from './crypto'
import type { D1Database, D1Statement } from './db'

const ISSUER = 'https://api.otya.site'
const RESOURCE = 'https://api.otya.site/mcp'
const AUTHORIZATION_ENDPOINT = ISSUER + '/v1/auth/mcp/authorize'
const TOKEN_ENDPOINT = ISSUER + '/v1/auth/mcp/token'
const REVOCATION_ENDPOINT = ISSUER + '/v1/auth/mcp/revoke'
const CONSENT_URL = 'https://space.otya.site/mcp/consent'
const SERVICE_NAME = 'oend'
const ACCESS_TTL = 600
const REFRESH_TTL = 30 * 24 * 60 * 60
const CODE_TTL = 90
const TRANSACTION_TTL = 10 * 60
const CIMD_MAX_BYTES = 16 * 1024
const BODY_MAX_BYTES = 8 * 1024
const SUPPORTED_SCOPES = new Set(['status:read'])
const SCOPE_DESCRIPTIONS: Record<string, string> = {
  'status:read': 'Read public Otya service availability and operational status.',
}

type D1BatchResult = { meta?: { changes?: number } }
type AtomicD1Database = D1Database & {
  batch(statements: D1Statement[]): Promise<D1BatchResult[]>
}
interface RateLimiter { limit(input: { key: string }): Promise<{ success: boolean }> }
interface Env {
  AUTH_DB?: D1Database
  AUTH_KV?: { get(key: string): Promise<string | null> }
  AUTH_JWT_SECRET?: string
  OTYA_MCP_OAUTH_ENABLED?: string
  AUTH_EDGE_RATE_LIMITER?: RateLimiter
}
type RecordValue = Record<string, unknown>
type User = { id: string; email: string }
type Client = {
  client_id: string
  owner_user_id: string | null
  client_name: string
  redirect_uris_json: string
  allowed_scopes_json: string
  environment: string
  registration_kind: string
  status: string
}

function response(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private, max-age=0',
      Pragma: 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  })
}
function oauthError(error: string, status = 400, description?: string): Response {
  return response({ error, ...(description ? { error_description: description } : {}) }, status)
}
function record(value: unknown): value is RecordValue {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
function database(env: Env): D1Database {
  if (!env.AUTH_DB) throw new Error('OID database unavailable')
  return env.AUTH_DB
}
function atomicDatabase(env: Env): AtomicD1Database {
  const authDb = database(env)
  if (typeof authDb.batch !== 'function') throw new Error('OID atomic database batch unavailable')
  return authDb as AtomicD1Database
}
function isEnabled(env: Env): boolean {
  return env.OTYA_MCP_OAUTH_ENABLED === 'true'
}
function randomId(): string {
  return crypto.randomUUID()
}
function randomToken(prefix = ''): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return prefix + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}
async function digestBytes(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
}
async function digestHex(value: string): Promise<string> {
  return Array.from(await digestBytes(value), byte => byte.toString(16).padStart(2, '0')).join('')
}
function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}
function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  if (a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index]
  return diff === 0
}
function jsonArray(value: unknown): string[] {
  if (typeof value !== 'string') return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) && parsed.every(item => typeof item === 'string') ? parsed : []
  } catch { return [] }
}
function parseScopes(value: string | null | undefined): string[] | null {
  const scopes = (value || '').trim().split(/\s+/).filter(Boolean)
  if (!scopes.length || scopes.some(scope => !SUPPORTED_SCOPES.has(scope))) return null
  return [...new Set(scopes)].sort()
}
function scopeText(scopes: string[]): string {
  return [...new Set(scopes)].sort().join(' ')
}
function subset(values: string[], allowed: string[]): boolean {
  const set = new Set(allowed)
  return values.every(value => set.has(value))
}
function isLoopback(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127(?:\.\d{1,3}){3}$/.test(host)
}
function isIpLiteral(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return host.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)
}
function validRedirectUri(value: string): boolean {
  if (!value || value.length > 2048 || value.trim() !== value) return false
  try {
    const uri = new URL(value)
    if (uri.username || uri.password || uri.hash) return false
    if (['code', 'state', 'error', 'iss'].some(key => uri.searchParams.has(key))) return false
    if (uri.protocol === 'https:') {
      const host = uri.hostname.toLowerCase()
      if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')
        || host.endsWith('.local') || host.endsWith('.test') || host.endsWith('.invalid')
        || isIpLiteral(host)) return false
      return true
    }
    return uri.protocol === 'http:' && isLoopback(uri.hostname)
  } catch { return false }
}
function validCimdUrl(clientId: string): boolean {
  if (clientId.length > 2048 || clientId.trim() !== clientId) return false
  try {
    const uri = new URL(clientId)
    const host = uri.hostname.toLowerCase()
    return uri.protocol === 'https:' && uri.pathname !== '/' && !uri.username && !uri.password
      && !uri.search && !uri.hash && host.includes('.') && !isIpLiteral(host)
      && host !== 'localhost' && !host.endsWith('.localhost') && !host.endsWith('.internal')
      && !host.endsWith('.local') && !host.endsWith('.test') && !host.endsWith('.invalid')
  } catch { return false }
}
async function rateAllowed(env: Env, key: string): Promise<boolean> {
  if (!env.AUTH_EDGE_RATE_LIMITER?.limit) return false
  try { return (await env.AUTH_EDGE_RATE_LIMITER.limit({ key })).success === true }
  catch { return false }
}
function clientIp(request: Request): string {
  const value = request.headers.get('CF-Connecting-IP') || ''
  return /^[0-9a-f:.]{2,64}$/i.test(value) ? value : 'unknown'
}
async function rateLimit(env: Env, request: Request, bucket: string): Promise<Response | null> {
  return await rateAllowed(env, 'mcp-oauth:' + bucket + ':' + clientIp(request))
    ? null
    : response({ error: 'temporarily_unavailable' }, 503)
}
async function readJson(request: Request): Promise<RecordValue | null> {
  if ((request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') return null
  const raw = await request.text()
  if (new TextEncoder().encode(raw).byteLength > BODY_MAX_BYTES) return null
  try {
    const value = JSON.parse(raw)
    return record(value) ? value : null
  } catch { return null }
}
async function readForm(request: Request): Promise<URLSearchParams | null> {
  if ((request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') return null
  const raw = await request.text()
  if (new TextEncoder().encode(raw).byteLength > BODY_MAX_BYTES) return null
  return new URLSearchParams(raw)
}
async function authenticatedUser(request: Request, env: Env): Promise<User | null> {
  // App management and consent require a current browser session, not merely an
  // account JWT that remains cryptographically valid after logout.
  if (!fromOend(request)) return null
  const sessionRefresh = request.headers.get('x-otya-session-refresh') || ''
  if (!sessionRefresh || sessionRefresh.length > 512 || /[\r\n]/.test(sessionRefresh) || !env.AUTH_KV?.get) return null
  const header = request.headers.get('Authorization') || ''
  if (!header.startsWith('Bearer ') || !env.AUTH_JWT_SECRET) return null
  const token = header.slice(7).trim()
  if (!token || token.length > 8192 || /[\r\n]/.test(token)) return null
  const payload = await verifyJwt(token, env.AUTH_JWT_SECRET)
  if (!payload?.sub) return null
  let activeSessionUser: string | null
  try {
    activeSessionUser = await env.AUTH_KV.get('rt:' + sessionRefresh)
  } catch {
    return null
  }
  if (activeSessionUser !== payload.sub) return null
  const row = await database(env).prepare('SELECT id, email, is_verified FROM users WHERE id = ? LIMIT 1')
    .bind(payload.sub).first<{ id?: string; email?: string | null; is_verified?: number }>()
  if (!row?.id || Number(row.is_verified) !== 1 || typeof row.email !== 'string' || !row.email) return null
  return { id: row.id, email: row.email }
}
async function audit(env: Env, userId: string, clientId: string, event: string, scopes: string[] = []): Promise<boolean> {
  try {
    await database(env).prepare('INSERT INTO mcp_oauth_events (id,user_id,client_id,event_type,scopes_json,created_at) VALUES (?,?,?,?,?,?)')
      .bind(randomId(), userId, clientId, event, JSON.stringify(scopes), Math.floor(Date.now() / 1000)).run()
    return true
  } catch { return false }
}
async function getClient(env: Env, clientId: string): Promise<Client | null> {
  return database(env).prepare('SELECT client_id,owner_user_id,client_name,redirect_uris_json,allowed_scopes_json,environment,registration_kind,status FROM mcp_oauth_clients WHERE client_id = ? LIMIT 1')
    .bind(clientId).first<Client>()
}

async function resolveCimdClient(env: Env, clientId: string): Promise<Client | null> {
  if (!validCimdUrl(clientId)) return null
  let fetched: Response
  try {
    fetched = await fetch(clientId, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(4000),
    })
  } catch { return null }
  const type = (fetched.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()
  if (fetched.status !== 200 || type !== 'application/json') {
    try { await fetched.body?.cancel() } catch {}
    return null
  }
  const declaredLength = Number(fetched.headers.get('Content-Length') || 0)
  if (Number.isFinite(declaredLength) && declaredLength > CIMD_MAX_BYTES) {
    try { await fetched.body?.cancel() } catch {}
    return null
  }
  const raw = await fetched.text().catch(() => '')
  if (new TextEncoder().encode(raw).byteLength > CIMD_MAX_BYTES) return null

  let metadata: RecordValue
  try {
    const parsed = JSON.parse(raw)
    if (!record(parsed)) return null
    metadata = parsed
  } catch { return null }

  if (metadata.client_id !== clientId || typeof metadata.client_name !== 'string'
    || metadata.client_name.trim().length < 2 || metadata.client_name.trim().length > 80
    || (metadata.token_endpoint_auth_method !== undefined && metadata.token_endpoint_auth_method !== 'none')) return null

  const grantTypes = Array.isArray(metadata.grant_types) ? metadata.grant_types : ['authorization_code']
  const responseTypes = Array.isArray(metadata.response_types) ? metadata.response_types : ['code']
  if (!grantTypes.includes('authorization_code') || !responseTypes.includes('code')) return null
  if (!Array.isArray(metadata.redirect_uris) || metadata.redirect_uris.length < 1 || metadata.redirect_uris.length > 10
    || !metadata.redirect_uris.every(uri => typeof uri === 'string' && validRedirectUri(uri))) return null

  const scopes = typeof metadata.scope === 'string' ? parseScopes(metadata.scope) : ['status:read']
  if (!scopes?.length) return null
  const redirects = [...new Set(metadata.redirect_uris as string[])]
  const now = Math.floor(Date.now() / 1000)
  try {
    await database(env).prepare("INSERT OR IGNORE INTO mcp_oauth_clients (client_id,owner_user_id,client_name,redirect_uris_json,allowed_scopes_json,environment,registration_kind,status,created_at,updated_at) VALUES (?,NULL,?,?,?,'development','cimd','active',?,?)")
      .bind(clientId, metadata.client_name.trim(), JSON.stringify(redirects), JSON.stringify(scopes), now, now).run()
  } catch { return null }
  const stored = await getClient(env, clientId)
  if (!stored || stored.status !== 'active' || stored.registration_kind !== 'cimd') return null
  // Pin the first accepted CIMD metadata snapshot. A changed name, redirect set
  // or scope ceiling is rejected; it cannot silently widen an existing client.
  if (stored.client_name !== metadata.client_name.trim()
    || JSON.stringify(jsonArray(stored.redirect_uris_json)) !== JSON.stringify(redirects)
    || JSON.stringify(jsonArray(stored.allowed_scopes_json)) !== JSON.stringify(scopes)) return null
  return stored
}
async function resolveClient(env: Env, clientId: string): Promise<Client | null> {
  if (!clientId || clientId.length > 2048) return null
  const found = await getClient(env, clientId)
  if (found) return found.status === 'active' ? found : null
  return resolveCimdClient(env, clientId)
}

function metadata(): Response {
  return response({
    issuer: ISSUER,
    authorization_endpoint: AUTHORIZATION_ENDPOINT,
    token_endpoint: TOKEN_ENDPOINT,
    revocation_endpoint: REVOCATION_ENDPOINT,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['status:read'],
    authorization_response_iss_parameter_supported: true,
    client_id_metadata_document_supported: true,
  }, 200, { 'Cache-Control': 'public, max-age=300' })
}
function addRedirectParameters(redirectUri: string, params: Record<string, string>): string {
  const target = new URL(redirectUri)
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value)
  return target.toString()
}

async function authorize(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return oauthError('invalid_request', 405)
  const limited = await rateLimit(env, request, 'authorize')
  if (limited) return limited
  const query = new URL(request.url).searchParams
  const clientId = query.get('client_id') || ''
  const client = await resolveClient(env, clientId)
  if (!client) return oauthError('invalid_client', 400, 'The client is not registered or its metadata is invalid.')
  const redirectUri = query.get('redirect_uri') || ''
  if (!jsonArray(client.redirect_uris_json).includes(redirectUri) || !validRedirectUri(redirectUri)) {
    return oauthError('invalid_request', 400, 'The redirect URI is not registered exactly for this client.')
  }
  if (query.get('response_type') !== 'code') return oauthError('unsupported_response_type', 400)
  if (query.get('resource') !== RESOURCE) return oauthError('invalid_target', 400)
  const state = query.get('state') || ''
  const challenge = query.get('code_challenge') || ''
  if (state.length < 8 || state.length > 512 || /[\r\n]/.test(state)) return oauthError('invalid_request', 400, 'A transaction-specific state value is required.')
  if (query.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) {
    return oauthError('invalid_request', 400, 'PKCE S256 is required.')
  }
  const scopes = parseScopes(query.get('scope') || 'status:read')
  if (!scopes || !subset(scopes, jsonArray(client.allowed_scopes_json))) return oauthError('invalid_scope', 400)
  const requestId = randomToken('req_')
  const now = Math.floor(Date.now() / 1000)
  await database(env).prepare('INSERT INTO mcp_oauth_transactions (request_hash,client_id,redirect_uri,state,code_challenge,resource,scopes_json,created_at,expires_at,consumed_at) VALUES (?,?,?,?,?,?,?,?,?,NULL)')
    .bind(await digestHex(requestId), client.client_id, redirectUri, state, challenge, RESOURCE, JSON.stringify(scopes), now, now + TRANSACTION_TTL).run()
  const target = new URL(CONSENT_URL)
  target.searchParams.set('request_id', requestId)
  return new Response(null, {
    status: 302,
    headers: {
      Location: target.toString(),
      'Cache-Control': 'no-store, private, max-age=0',
      Pragma: 'no-cache',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
function fromOend(request: Request): boolean {
  return request.headers.get('x-otya-service') === 'oend'
}

async function consentContext(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return response({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })
  if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
  if (!await authenticatedUser(request, env)) return response({ error: 'authentication_required' }, 401)
  const requestId = new URL(request.url).searchParams.get('request_id') || ''
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(requestId)) return response({ error: 'invalid_request' }, 400)
  const tx = await database(env).prepare('SELECT t.client_id,t.redirect_uri,t.resource,t.scopes_json,t.expires_at,t.consumed_at,c.client_name,c.status AS client_status FROM mcp_oauth_transactions t JOIN mcp_oauth_clients c ON c.client_id=t.client_id WHERE t.request_hash=? LIMIT 1')
    .bind(await digestHex(requestId)).first<RecordValue>()
  const now = Math.floor(Date.now() / 1000)
  if (!tx || tx.client_status !== 'active' || Number(tx.expires_at) <= now || tx.consumed_at) {
    return response({ error: 'authorization_request_expired' }, 410)
  }
  let redirectOrigin = 'Registered client'
  try { redirectOrigin = new URL(String(tx.redirect_uri)).origin } catch {}
  const scopes = jsonArray(tx.scopes_json)
  return response({
    ok: true,
    client_id: tx.client_id,
    client_name: tx.client_name,
    resource: tx.resource,
    scopes: scopes.map(name => ({ name, description: SCOPE_DESCRIPTIONS[name] || 'Access an approved Otya capability.' })),
    redirect_origin: redirectOrigin,
    expires_at: tx.expires_at,
  })
}

async function consentRespond(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return response({ error: 'method_not_allowed' }, 405, { Allow: 'POST' })
  if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
  const user = await authenticatedUser(request, env)
  if (!user) return response({ error: 'authentication_required' }, 401)
  const body = await readJson(request)
  if (!body || Object.keys(body).some(key => !['request_id', 'decision'].includes(key))) return response({ error: 'invalid_request' }, 400)
  const requestId = typeof body.request_id === 'string' ? body.request_id : ''
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(requestId) || !['approve', 'deny'].includes(String(body.decision))) return response({ error: 'invalid_request' }, 400)

  const now = Math.floor(Date.now() / 1000)
  const hash = await digestHex(requestId)
  const tx = await database(env).prepare('SELECT t.client_id,t.redirect_uri,t.state,t.resource,t.scopes_json,t.code_challenge,t.expires_at,t.consumed_at,c.status AS client_status FROM mcp_oauth_transactions t JOIN mcp_oauth_clients c ON c.client_id=t.client_id WHERE t.request_hash=? LIMIT 1')
    .bind(hash).first<RecordValue>()
  if (!tx || tx.client_status !== 'active' || Number(tx.expires_at) <= now || tx.consumed_at) return response({ error: 'authorization_request_expired' }, 410)

  const claimed = await database(env).prepare('UPDATE mcp_oauth_transactions SET consumed_at=? WHERE request_hash=? AND consumed_at IS NULL AND expires_at>?')
    .bind(now, hash, now).run()
  if (Number(claimed.meta?.changes || 0) !== 1) return response({ error: 'authorization_request_already_used' }, 409)
  const scopes = jsonArray(tx.scopes_json)
  const clientId = String(tx.client_id)
  const redirectUri = String(tx.redirect_uri)
  const state = String(tx.state)

  if (body.decision === 'deny') {
    if (!await audit(env, user.id, clientId, 'consent_denied', scopes)) return response({ error: 'audit_unavailable' }, 503)
    return response({ ok: true, redirect_url: addRedirectParameters(redirectUri, { error: 'access_denied', state, iss: ISSUER }) })
  }

  const grantId = randomId()
  const code = randomToken('code_')
  const codeHash = await digestHex(code)
  try {
    await database(env).prepare('INSERT INTO mcp_oauth_grants (grant_id,user_id,client_id,resource,scopes_json,status,consented_at,revoked_at) VALUES (?,?,?,?,?,"active",?,NULL)')
      .bind(grantId, user.id, clientId, RESOURCE, JSON.stringify(scopes), now).run()
    if (!await audit(env, user.id, clientId, 'consent_approved', scopes)) throw new Error('Audit unavailable')
    await database(env).prepare('INSERT INTO mcp_oauth_codes (code_hash,grant_id,user_id,client_id,redirect_uri,resource,scopes_json,code_challenge,expires_at,consumed_at) VALUES (?,?,?,?,?,?,?,?,?,NULL)')
      .bind(codeHash, grantId, user.id, clientId, redirectUri, RESOURCE, JSON.stringify(scopes), String(tx.code_challenge), now + CODE_TTL).run()
  } catch {
    await database(env).prepare('UPDATE mcp_oauth_grants SET status="revoked",revoked_at=? WHERE grant_id=?')
      .bind(now, grantId).run().catch(() => undefined)
    return response({ error: 'authorization_unavailable' }, 503)
  }
  return response({ ok: true, redirect_url: addRedirectParameters(redirectUri, { code, state, iss: ISSUER }) })
}

async function auditTokenPair(env: Env, userId: string, clientId: string, event: string, scopes: string[]): Promise<boolean> {
  return audit(env, userId, clientId, event, scopes)
}
async function issueTokens(env: Env, userId: string, clientId: string, grantId: string, scopes: string[], familyId?: string) {
  const now = Math.floor(Date.now() / 1000)
  const family = familyId || randomId()
  const access = randomToken('at_')
  const refresh = randomToken('rt_')
  const accessHash = await digestHex(access)
  const refreshHash = await digestHex(refresh)
  const scopesJson = JSON.stringify(scopes)
  try {
    const atomicDb = atomicDatabase(env)
    // Keep the bearer-token pair all-or-nothing in one D1 transaction.
    await atomicDb.batch([
      atomicDb.prepare('INSERT INTO mcp_oauth_tokens (token_hash,token_type,token_family_id,grant_id,user_id,client_id,resource,environment,scopes_json,expires_at,created_at,revoked_at,replaced_by_hash,last_used_at) VALUES (?,"access",?,?,?,?,?,"development",?,?,?,NULL,NULL,?)')
        .bind(accessHash, family, grantId, userId, clientId, RESOURCE, scopesJson, now + ACCESS_TTL, now, now),
      atomicDb.prepare('INSERT INTO mcp_oauth_tokens (token_hash,token_type,token_family_id,grant_id,user_id,client_id,resource,environment,scopes_json,expires_at,created_at,revoked_at,replaced_by_hash,last_used_at) VALUES (?,"refresh",?,?,?,?,?,"development",?,?,?,NULL,NULL,?)')
        .bind(refreshHash, family, grantId, userId, clientId, RESOURCE, scopesJson, now + REFRESH_TTL, now, now),
    ])
  } catch {
    // A failed D1 batch rolls back both inserts.
    return null
  }
  if (!await auditTokenPair(env, userId, clientId, familyId ? 'token_refreshed' : 'token_issued', scopes)) {
    await database(env).prepare('UPDATE mcp_oauth_tokens SET revoked_at=? WHERE token_family_id=? AND revoked_at IS NULL')
      .bind(now, family).run().catch(() => undefined)
    return null
  }
  return {
    access_token: access,
    refresh_token: refresh,
    expires_in: ACCESS_TTL,
    refresh_expires_in: REFRESH_TTL,
    scope: scopeText(scopes),
    token_type: 'Bearer',
    resource: RESOURCE,
  }
}
async function revokeFamily(env: Env, family: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000)
  await database(env).prepare('UPDATE mcp_oauth_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE token_family_id=?')
    .bind(now, family).run()
}

async function tokenEndpoint(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return oauthError('invalid_request', 405)
  const form = await readForm(request)
  if (!form) return oauthError('invalid_request')
  const clientId = form.get('client_id') || ''
  const limited = await rateLimit(env, request, 'token:' + (clientId || 'unknown'))
  if (limited) return limited
  const client = await getClient(env, clientId)
  if (!client || client.status !== 'active') return oauthError('invalid_client', 401)
  if (form.get('resource') !== RESOURCE) return oauthError('invalid_target')
  const grantType = form.get('grant_type') || ''

  if (grantType === 'authorization_code') {
    const code = form.get('code') || ''
    const redirectUri = form.get('redirect_uri') || ''
    const verifier = form.get('code_verifier') || ''
    if (!code || !redirectUri || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return oauthError('invalid_request')
    const codeHash = await digestHex(code)
    const row = await database(env).prepare('SELECT code_hash,grant_id,user_id,client_id,redirect_uri,resource,scopes_json,code_challenge,expires_at,consumed_at FROM mcp_oauth_codes WHERE code_hash=? LIMIT 1')
      .bind(codeHash).first<RecordValue>()
    const now = Math.floor(Date.now() / 1000)
    if (!row || row.consumed_at || Number(row.expires_at) <= now || row.client_id !== clientId
      || row.redirect_uri !== redirectUri || row.resource !== RESOURCE) return oauthError('invalid_grant')
    const proof = base64url(await digestBytes(verifier))
    if (typeof row.code_challenge !== 'string' || !constantTimeEqual(proof, row.code_challenge)) return oauthError('invalid_grant')
    const grant = await database(env).prepare('SELECT status,scopes_json FROM mcp_oauth_grants WHERE grant_id=? AND user_id=? AND client_id=? LIMIT 1')
      .bind(row.grant_id, row.user_id, clientId).first<RecordValue>()
    if (!grant || grant.status !== 'active') return oauthError('invalid_grant')
    const allowed = jsonArray(row.scopes_json)
    const scopes = form.get('scope') ? parseScopes(form.get('scope')) : allowed
    if (!scopes || !subset(scopes, allowed)) return oauthError('invalid_scope')
    const consumed = await database(env).prepare('UPDATE mcp_oauth_codes SET consumed_at=? WHERE code_hash=? AND consumed_at IS NULL AND expires_at>?')
      .bind(now, codeHash, now).run()
    if (Number(consumed.meta?.changes || 0) !== 1) return oauthError('invalid_grant')
    const tokens = await issueTokens(env, String(row.user_id), clientId, String(row.grant_id), scopes)
    return tokens ? response(tokens) : oauthError('temporarily_unavailable', 503)
  }

  if (grantType === 'refresh_token') {
    const refresh = form.get('refresh_token') || ''
    if (!refresh) return oauthError('invalid_request')
    const hash = await digestHex(refresh)
    const token = await database(env).prepare('SELECT token_hash,token_type,token_family_id,grant_id,user_id,client_id,resource,environment,scopes_json,expires_at,revoked_at FROM mcp_oauth_tokens WHERE token_hash=? LIMIT 1')
      .bind(hash).first<RecordValue>()
    if (!token || token.token_type !== 'refresh' || token.client_id !== clientId || token.resource !== RESOURCE) return oauthError('invalid_grant')
    const family = String(token.token_family_id)
    if (token.revoked_at) {
      await revokeFamily(env, family)
      await audit(env, String(token.user_id), clientId, 'refresh_replay_detected', jsonArray(token.scopes_json))
      return oauthError('invalid_grant')
    }
    const now = Math.floor(Date.now() / 1000)
    if (Number(token.expires_at) <= now || token.environment !== 'development') return oauthError('invalid_grant')
    const grant = await database(env).prepare('SELECT status FROM mcp_oauth_grants WHERE grant_id=? AND user_id=? AND client_id=? LIMIT 1')
      .bind(token.grant_id, token.user_id, clientId).first<{ status?: string }>()
    if (!grant || grant.status !== 'active') return oauthError('invalid_grant')
    const originalScopes = jsonArray(token.scopes_json)
    const scopes = form.get('scope') ? parseScopes(form.get('scope')) : originalScopes
    if (!scopes || !subset(scopes, originalScopes)) return oauthError('invalid_scope')

    const newRefresh = randomToken('rt_')
    const newRefreshHash = await digestHex(newRefresh)
    const access = randomToken('at_')
    const accessHash = await digestHex(access)
    const replacementScopes = JSON.stringify(scopes)
    let rotationResults: D1BatchResult[]
    try {
      const atomicDb = atomicDatabase(env)
      // The old token is consumed and both replacements are inserted atomically.
      // Each INSERT selects from the updated old-token row, so no replacement
      // is created if the guarded UPDATE loses a concurrent replay race.
      rotationResults = await atomicDb.batch([
        atomicDb.prepare('UPDATE mcp_oauth_tokens SET revoked_at=?,replaced_by_hash=? WHERE token_hash=? AND token_type="refresh" AND revoked_at IS NULL AND expires_at>?')
          .bind(now, newRefreshHash, hash, now),
        atomicDb.prepare('INSERT INTO mcp_oauth_tokens (token_hash,token_type,token_family_id,grant_id,user_id,client_id,resource,environment,scopes_json,expires_at,created_at,revoked_at,replaced_by_hash,last_used_at) SELECT ?,"access",?,?,?,?,?,"development",?,?,?,NULL,NULL,? FROM mcp_oauth_tokens WHERE token_hash=? AND token_type="refresh" AND revoked_at=? AND replaced_by_hash=?')
          .bind(accessHash, family, token.grant_id, token.user_id, clientId, RESOURCE, replacementScopes, now + ACCESS_TTL, now, now, hash, now, newRefreshHash),
        atomicDb.prepare('INSERT INTO mcp_oauth_tokens (token_hash,token_type,token_family_id,grant_id,user_id,client_id,resource,environment,scopes_json,expires_at,created_at,revoked_at,replaced_by_hash,last_used_at) SELECT ?,"refresh",?,?,?,?,?,"development",?,?,?,NULL,NULL,? FROM mcp_oauth_tokens WHERE token_hash=? AND token_type="refresh" AND revoked_at=? AND replaced_by_hash=?')
          .bind(newRefreshHash, family, token.grant_id, token.user_id, clientId, RESOURCE, replacementScopes, now + REFRESH_TTL, now, now, hash, now, newRefreshHash),
      ])
    } catch {
      // D1 rolls the entire batch back if any statement fails.
      return oauthError('temporarily_unavailable', 503)
    }
    if (Number(rotationResults[0]?.meta?.changes || 0) !== 1
      || Number(rotationResults[1]?.meta?.changes || 0) !== 1
      || Number(rotationResults[2]?.meta?.changes || 0) !== 1) {
      // Conditional SELECTs prevent orphan replacements if a replay won.
      await revokeFamily(env, family)
      await audit(env, String(token.user_id), clientId, 'refresh_replay_detected', originalScopes)
      return oauthError('invalid_grant')
    }
    if (!await audit(env, String(token.user_id), clientId, 'token_refreshed', scopes)) {
      await revokeFamily(env, family)
      return oauthError('temporarily_unavailable', 503)
    }
    return response({
      access_token: access, refresh_token: newRefresh, expires_in: ACCESS_TTL,
      refresh_expires_in: REFRESH_TTL, scope: scopeText(scopes), token_type: 'Bearer', resource: RESOURCE,
    })
  }

  return oauthError('unsupported_grant_type')
}

async function revocationEndpoint(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return oauthError('invalid_request', 405)
  const form = await readForm(request)
  if (!form) return oauthError('invalid_request')
  const clientId = form.get('client_id') || ''
  const limited = await rateLimit(env, request, 'revoke:' + (clientId || 'unknown'))
  if (limited) return limited
  const token = form.get('token') || ''
  if (!token) return response({})
  const hash = await digestHex(token)
  const row = await database(env).prepare('SELECT token_hash,token_family_id,client_id,token_type,user_id,scopes_json FROM mcp_oauth_tokens WHERE token_hash=? LIMIT 1')
    .bind(hash).first<RecordValue>()
  if (!row || row.client_id !== clientId) return response({})
  if (row.token_type === 'refresh') await revokeFamily(env, String(row.token_family_id))
  else await database(env).prepare('UPDATE mcp_oauth_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE token_hash=?')
    .bind(Math.floor(Date.now() / 1000), hash).run()
  await audit(env, String(row.user_id), clientId, 'token_revoked', jsonArray(row.scopes_json))
  return response({})
}

async function verifyResourceToken(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return response({ error: 'method_not_allowed' }, 405)
  if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
  const body = await readJson(request)
  if (!body || body.resource !== RESOURCE) return response({ ok: false }, 401)
  const header = request.headers.get('Authorization') || ''
  if (!header.startsWith('Bearer ')) return response({ ok: false }, 401)
  const token = header.slice(7).trim()
  if (!token || token.length > 8192 || /[\r\n]/.test(token)) return response({ ok: false }, 401)
  const hash = await digestHex(token)
  const row = await database(env).prepare('SELECT t.token_type,t.client_id,t.environment,t.scopes_json,t.expires_at,t.revoked_at,t.resource,g.status AS grant_status,g.scopes_json AS grant_scopes_json,c.status AS client_status FROM mcp_oauth_tokens t JOIN mcp_oauth_grants g ON g.grant_id=t.grant_id JOIN mcp_oauth_clients c ON c.client_id=t.client_id WHERE t.token_hash=? LIMIT 1')
    .bind(hash).first<RecordValue>()
  const now = Math.floor(Date.now() / 1000)
  const scopes = jsonArray(row?.scopes_json)
  if (!row || row.token_type !== 'access' || row.resource !== RESOURCE || row.environment !== 'development'
    || row.grant_status !== 'active' || row.client_status !== 'active' || row.revoked_at
    || Number(row.expires_at) <= now || !row.client_id || !scopes.length
    || !subset(scopes, jsonArray(row.grant_scopes_json))) return response({ ok: false }, 401)
  await database(env).prepare('UPDATE mcp_oauth_tokens SET last_used_at=? WHERE token_hash=?')
    .bind(now, hash).run()
  return response({
    ok: true, token_type: 'mcp', resource: RESOURCE, client_id: row.client_id,
    environment: row.environment, scopes, expires_at: Number(row.expires_at),
  })
}

async function clientCollection(request: Request, env: Env): Promise<Response> {
  if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
  const user = await authenticatedUser(request, env)
  if (!user) return response({ error: 'verified_account_required' }, 401)
  if (request.method === 'GET') {
    const rows = await database(env).prepare('SELECT client_id,client_name,redirect_uris_json,allowed_scopes_json,environment,status,created_at FROM mcp_oauth_clients WHERE owner_user_id=? AND registration_kind="pre_registered" ORDER BY created_at DESC LIMIT 100')
      .bind(user.id).all<RecordValue>()
    return response({ clients: rows.results.map(row => ({
      client_id: row.client_id,
      client_name: row.client_name,
      redirect_uris: jsonArray(row.redirect_uris_json),
      scopes: jsonArray(row.allowed_scopes_json),
      environment: row.environment,
      status: row.status,
      created_at: row.created_at,
    })) })
  }
  if (request.method !== 'POST') return response({ error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' })
  const limited = await rateLimit(env, request, 'client-create:' + user.id)
  if (limited) return limited
  const body = await readJson(request)
  if (!body || Object.keys(body).some(key => !['client_name', 'redirect_uris', 'scopes'].includes(key))) return response({ error: 'invalid_request' }, 400)
  const name = typeof body.client_name === 'string' ? body.client_name.trim() : ''
  const redirects = body.redirect_uris
  const scopes = Array.isArray(body.scopes) ? body.scopes.filter((scope): scope is string => typeof scope === 'string') : ['status:read']
  if (name.length < 2 || name.length > 80 || !Array.isArray(redirects) || redirects.length < 1 || redirects.length > 10
    || !redirects.every(uri => typeof uri === 'string' && validRedirectUri(uri))
    || !scopes.length || scopes.some(scope => !SUPPORTED_SCOPES.has(scope))) return response({ error: 'invalid_client_metadata' }, 400)

  const clientId = 'otya_dev_' + randomToken().slice(0, 32)
  const uniqueRedirects = [...new Set(redirects as string[])]
  const uniqueScopes = [...new Set(scopes)].sort()
  const now = Math.floor(Date.now() / 1000)
  await database(env).prepare('INSERT INTO mcp_oauth_clients (client_id,owner_user_id,client_name,redirect_uris_json,allowed_scopes_json,environment,registration_kind,status,created_at,updated_at) VALUES (?,?,?,?,?, "development","pre_registered","active",?,?)')
    .bind(clientId, user.id, name, JSON.stringify(uniqueRedirects), JSON.stringify(uniqueScopes), now, now).run()
  if (!await audit(env, user.id, clientId, 'client_created', uniqueScopes)) {
    await database(env).prepare('UPDATE mcp_oauth_clients SET status="revoked",updated_at=? WHERE client_id=?')
      .bind(now, clientId).run()
    return response({ error: 'audit_unavailable' }, 503)
  }
  return response({ client_id: clientId, client_name: name, redirect_uris: uniqueRedirects, scopes: uniqueScopes, environment: 'development', status: 'active' }, 201)
}

async function deleteClient(request: Request, env: Env, clientId: string): Promise<Response> {
  if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
  if (request.method !== 'DELETE') return response({ error: 'method_not_allowed' }, 405, { Allow: 'DELETE' })
  const user = await authenticatedUser(request, env)
  if (!user) return response({ error: 'verified_account_required' }, 401)
  if (!/^otya_dev_[A-Za-z0-9_-]{16,64}$/.test(clientId)) return response({ error: 'not_found' }, 404)
  const now = Math.floor(Date.now() / 1000)
  const changed = await database(env).prepare('UPDATE mcp_oauth_clients SET status="revoked",updated_at=? WHERE client_id=? AND owner_user_id=? AND registration_kind="pre_registered"')
    .bind(now, clientId, user.id).run()
  if (Number(changed.meta?.changes || 0) !== 1) return response({ error: 'not_found' }, 404)
  await database(env).prepare('UPDATE mcp_oauth_grants SET status="revoked",revoked_at=COALESCE(revoked_at,?) WHERE client_id=?')
    .bind(now, clientId).run()
  await database(env).prepare('UPDATE mcp_oauth_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE client_id=?')
    .bind(now, clientId).run()
  await database(env).prepare('UPDATE mcp_oauth_codes SET consumed_at=COALESCE(consumed_at,?) WHERE client_id=?')
    .bind(now, clientId).run()
  if (!await audit(env, user.id, clientId, 'client_revoked')) return response({ error: 'audit_unavailable' }, 503)
  return response({ ok: true })
}

async function grantCollection(request: Request, env: Env): Promise<Response> {
  if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
  const user = await authenticatedUser(request, env)
  if (!user) return response({ error: 'verified_account_required' }, 401)
  if (request.method !== 'GET') return response({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })
  const rows = await database(env).prepare('SELECT g.grant_id,g.client_id,g.resource,g.scopes_json,g.status,g.consented_at,g.revoked_at,c.client_name FROM mcp_oauth_grants g JOIN mcp_oauth_clients c ON c.client_id=g.client_id WHERE g.user_id=? ORDER BY g.consented_at DESC LIMIT 100')
    .bind(user.id).all<RecordValue>()
  return response({ grants: rows.results.map(row => ({
    grant_id: row.grant_id,
    client_id: row.client_id,
    client_name: row.client_name,
    resource: row.resource,
    scopes: jsonArray(row.scopes_json),
    status: row.status,
    consented_at: row.consented_at,
    revoked_at: row.revoked_at,
  })) })
}

async function deleteGrant(request: Request, env: Env, grantId: string): Promise<Response> {
  if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
  if (request.method !== 'DELETE') return response({ error: 'method_not_allowed' }, 405, { Allow: 'DELETE' })
  const user = await authenticatedUser(request, env)
  if (!user) return response({ error: 'verified_account_required' }, 401)
  const current = await database(env).prepare('SELECT client_id FROM mcp_oauth_grants WHERE grant_id=? AND user_id=? LIMIT 1')
    .bind(grantId, user.id).first<{ client_id?: string }>()
  if (!current?.client_id) return response({ error: 'not_found' }, 404)
  const now = Math.floor(Date.now() / 1000)
  const changed = await database(env).prepare('UPDATE mcp_oauth_grants SET status="revoked",revoked_at=COALESCE(revoked_at,?) WHERE grant_id=? AND user_id=? AND status="active"')
    .bind(now, grantId, user.id).run()
  if (Number(changed.meta?.changes || 0) !== 1) return response({ error: 'not_found' }, 404)
  await database(env).prepare('UPDATE mcp_oauth_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE grant_id=?')
    .bind(now, grantId).run()
  if (!await audit(env, user.id, current.client_id, 'grant_revoked')) return response({ error: 'audit_unavailable' }, 503)
  return response({ ok: true })
}

async function revokeAllGrants(request: Request, env: Env): Promise<Response> {
  if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
  if (request.method !== 'POST') return response({ error: 'method_not_allowed' }, 405, { Allow: 'POST' })
  const user = await authenticatedUser(request, env)
  if (!user) return response({ error: 'verified_account_required' }, 401)
  const now = Math.floor(Date.now() / 1000)
  await database(env).prepare('UPDATE mcp_oauth_grants SET status="revoked",revoked_at=COALESCE(revoked_at,?) WHERE user_id=? AND status="active"')
    .bind(now, user.id).run()
  await database(env).prepare('UPDATE mcp_oauth_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE user_id=?')
    .bind(now, user.id).run()
  if (!await audit(env, user.id, '*', 'all_grants_revoked')) return response({ error: 'audit_unavailable' }, 503)
  return response({ ok: true })
}

export async function cleanupExpiredMcpOauth(env: Env): Promise<void> {
  if (!isEnabled(env)) return
  const now = Math.floor(Date.now() / 1000)
  await database(env).prepare('DELETE FROM mcp_oauth_transactions WHERE expires_at < ?').bind(now - 86400).run()
  await database(env).prepare('DELETE FROM mcp_oauth_codes WHERE expires_at < ?').bind(now - 86400).run()
  await database(env).prepare('DELETE FROM mcp_oauth_tokens WHERE expires_at < ? OR revoked_at < ?').bind(now - 90 * 86400, now - 90 * 86400).run()
  await database(env).prepare('DELETE FROM mcp_oauth_events WHERE created_at < ?').bind(now - 365 * 86400).run()
}

export async function handleMcpOauthRequest(request: Request, env: Env): Promise<Response | null> {
  const path = new URL(request.url).pathname
  const known = path === '/.well-known/oauth-authorization-server'
    || path === '/auth/mcp/authorize'
    || path === '/auth/mcp/token'
    || path === '/auth/mcp/revoke'
    || path === '/auth/mcp/verify'
    || path === '/auth/mcp/consent/context'
    || path === '/auth/mcp/consent/respond'
    || path === '/auth/mcp/clients'
    || path.startsWith('/auth/mcp/clients/')
    || path === '/auth/mcp/grants'
    || path === '/auth/mcp/grants/revoke-all'
    || path.startsWith('/auth/mcp/grants/')
  if (!known) return null
  if (!isEnabled(env)) return response({ error: 'mcp_oauth_disabled' }, 503)

  try {
    if (path === '/.well-known/oauth-authorization-server') {
      if (!fromOend(request)) return response({ error: 'service_not_allowed' }, 403)
      if (request.method !== 'GET') return response({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })
      return metadata()
    }
    if (path === '/auth/mcp/authorize') return authorize(request, env)
    if (path === '/auth/mcp/token') return tokenEndpoint(request, env)
    if (path === '/auth/mcp/revoke') return revocationEndpoint(request, env)
    if (path === '/auth/mcp/verify') return verifyResourceToken(request, env)
    if (path === '/auth/mcp/consent/context') return consentContext(request, env)
    if (path === '/auth/mcp/consent/respond') return consentRespond(request, env)
    if (path === '/auth/mcp/clients') return clientCollection(request, env)
    if (path.startsWith('/auth/mcp/clients/')) return deleteClient(request, env, decodeURIComponent(path.slice('/auth/mcp/clients/'.length)))
    if (path === '/auth/mcp/grants') return grantCollection(request, env)
    if (path === '/auth/mcp/grants/revoke-all') return revokeAllGrants(request, env)
    if (path.startsWith('/auth/mcp/grants/')) return deleteGrant(request, env, decodeURIComponent(path.slice('/auth/mcp/grants/'.length)))
    return null
  } catch (error) {
    console.error('[oid/mcp-oauth]', error instanceof Error ? error.name : 'UnknownError')
    return response({ error: 'temporarily_unavailable' }, 503)
  }
}
