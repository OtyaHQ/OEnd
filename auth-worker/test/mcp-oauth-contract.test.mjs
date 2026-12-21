import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const source = read('src/mcp-oauth.ts')
const entrypoint = read('src/production-entrypoint.ts')
const config = read('wrangler.toml')
const migration = read('migrations/20261215_mcp_oauth.sql')
const databaseTypes = read('src/db.ts')

test('OID MCP OAuth is additive and disabled by default', () => {
  assert.match(config, /^OTYA_MCP_OAUTH_ENABLED = "false"$/m)
  assert.match(entrypoint, /handleMcpOauthRequest/)
  assert.match(source, /if \(!isEnabled\(env\)\) return response\(\{ error: 'mcp_oauth_disabled' \}, 503\)/)
})

test('OID metadata advertises canonical endpoints, S256 and Client ID Metadata Documents', () => {
  assert.match(source, /issuer: ISSUER/)
  assert.match(source, /authorization_endpoint: AUTHORIZATION_ENDPOINT/)
  assert.match(source, /token_endpoint: TOKEN_ENDPOINT/)
  assert.match(source, /revocation_endpoint: REVOCATION_ENDPOINT/)
  assert.match(source, /code_challenge_methods_supported: \['S256'\]/)
  assert.match(source, /client_id_metadata_document_supported: true/)
  assert.match(source, /INSERT OR IGNORE INTO mcp_oauth_clients/)
  assert.match(source, /Pin the first accepted CIMD metadata snapshot/)
  assert.match(source, /authorization_response_iss_parameter_supported: true/)
})

test('developer client registration is owner-scoped and development-only', () => {
  assert.match(source, /WHERE owner_user_id=\? AND registration_kind='pre_registered'/)
  assert.match(source, /'development','pre_registered','active'/)
  assert.match(source, /is_verified/)
  assert.match(source, /validRedirectUri/)
})

test('authorization checks exact redirect, exact resource, state and PKCE S256', () => {
  assert.match(source, /jsonArray\(client\.redirect_uris_json\)\.includes\(redirectUri\)/)
  assert.match(source, /query\.get\('resource'\) !== RESOURCE/)
  assert.match(source, /query\.get\('code_challenge_method'\) !== 'S256'/)
  assert.match(source, /state\.length < 8/)
  assert.match(source, /UPDATE mcp_oauth_transactions SET consumed_at/)
})

test('consent and resource verification are restricted to the OEnd service binding', () => {
  assert.match(source, /request\.headers\.get\('x-otya-service'\) === 'oend'/)
  assert.match(source, /if \(!fromOend\(request\)\) return response\(\{ error: 'service_not_allowed' \}, 403\)/)
  assert.match(source, /consent_approved/)
  assert.match(source, /consent_denied/)
  assert.match(source, /function verifyResourceToken/)
})

test('authorization codes and tokens are digested; refresh replay revokes the token family', () => {
  assert.match(source, /digestHex\(code\)/)
  assert.match(source, /digestHex\(token\)/)
  assert.match(source, /refresh_replay_detected/)
  assert.match(source, /revokeFamily\(env, family\)/)
  assert.match(source, /token_type !== 'access'/)
  assert.match(source, /token\.environment !== 'development'/)
})

test('migration defines only additive OID OAuth tables', () => {
  for (const name of ['mcp_oauth_clients','mcp_oauth_transactions','mcp_oauth_grants','mcp_oauth_codes','mcp_oauth_tokens','mcp_oauth_events']) {
    assert.match(migration, new RegExp('CREATE TABLE IF NOT EXISTS ' + name))
  }
  assert.match(migration, /FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/)
  assert.match(migration, /environment TEXT NOT NULL CHECK \(environment IN \('development'\)\)/)
  assert.doesNotMatch(migration, /DROP TABLE|ALTER TABLE users|DELETE FROM users/i)
})


test('MCP token-pair creation and refresh rotation use atomic D1 batches', () => {
  assert.match(databaseTypes, /batch\?\(statements: D1Statement\[\]\)/)
  assert.match(source, /function atomicDatabase\(env: Env\): AtomicD1Database/)
  assert.match(source, /atomicDb\.batch\(\[/)
  assert.match(source, /let rotationResults: D1BatchResult\[\]/)
  assert.match(source, /const rotated =|rotationResults\[0\]/)
  assert.match(source, /SELECT \?,'access'[\s\S]*WHERE token_hash=\? AND token_type='refresh' AND revoked_at=\? AND replaced_by_hash=\?/)
  assert.match(source, /SELECT \?,'refresh'[\s\S]*WHERE token_hash=\? AND token_type='refresh' AND revoked_at=\? AND replaced_by_hash=\?/)
  assert.match(source, /D1 rolls the entire batch back/)
})


test('OID account-owned MCP operations require active refresh-session proof on the private OEnd binding', () => {
  assert.match(source, /AUTH_KV\?: \{ get\(key: string\): Promise<string \| null> \}/)
  assert.match(source, /if \(!fromOend\(request\)\) return null/)
  assert.match(source, /x-otya-session-refresh/)
  assert.match(source, /env\.AUTH_KV\.get\('rt:' \+ sessionRefresh\)/)
  assert.match(source, /activeSessionUser !== payload\.sub/)
  assert.match(source, /async function clientCollection[\s\S]*if \(!fromOend\(request\)\)/)
  assert.match(source, /async function grantCollection[\s\S]*if \(!fromOend\(request\)\)/)
})
