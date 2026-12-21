import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { handleOtyaMcpRequest } from '../../src/lib/mcp/otya-mcp.mjs'

function moduleUrl(path) {
  return 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), 'utf8'), { mode: 'transform' })).toString('base64')
}
const cryptoUrl = moduleUrl('../src/crypto.ts')
const { signJwt } = await import(cryptoUrl)
const oauthSource = readFileSync(new URL('../src/mcp-oauth.ts', import.meta.url), 'utf8')
  .replace("from './crypto'", 'from ' + JSON.stringify(cryptoUrl))
  .replace("from '../../src/lib/mcp/transport.mjs'", 'from ' + JSON.stringify(new URL('../../src/lib/mcp/transport.mjs', import.meta.url).href))
const { handleMcpOauthRequest } = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(oauthSource, { mode: 'transform' })).toString('base64'))

const resource = 'https://api.otya.site/mcp'
const redirectUri = 'https://developer.example/callback'
const verifier = 'a'.repeat(43)
const challenge = createHash('sha256').update(verifier).digest('base64url')
const hash = value => createHash('sha256').update(value).digest('hex')

async function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL, is_verified INTEGER NOT NULL); INSERT INTO users VALUES ('a','a@example.invalid',1),('b','b@example.invalid',1);")
  db.exec(readFileSync(new URL('../migrations/20261215_mcp_oauth.sql', import.meta.url), 'utf8'))
  const AUTH_DB = {
    prepare(sql) {
      const stmt = db.prepare(sql)
      const bind = (...args) => ({
        bind,
        run: async () => ({ meta: { changes: Number(stmt.run(...args).changes) } }),
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({ results: stmt.all(...args) }),
        execute: () => ({ meta: { changes: Number(stmt.run(...args).changes) } }),
      })
      return bind()
    },
    async batch(statements) {
      db.exec('BEGIN')
      try { const out = statements.map(s => s.execute()); db.exec('COMMIT'); return out }
      catch (error) { db.exec('ROLLBACK'); throw error }
    },
  }
  const sessions = new Map([['rt:fixture-session-a','a'],['rt:fixture-session-b','b']])
  const secret = 'synthetic-in-memory-secret-only-not-a-production-credential'
  const now = Math.floor(Date.now()/1000)
  const tokens = Object.fromEntries(await Promise.all(['a','b'].map(async id => [id, await signJwt({ sub: id, email: id+'@example.invalid', iat: now, exp: now+600 }, secret)])))
  const env = { AUTH_DB, AUTH_JWT_SECRET: secret, AUTH_KV: { get: async key => sessions.get(key) ?? null }, OTYA_MCP_OAUTH_ENABLED: 'true', AUTH_EDGE_RATE_LIMITER: { limit: async () => ({success:true}) } }
  const auth = id => ({ 'x-otya-service':'oend', Authorization:'Bearer '+tokens[id], 'x-otya-session-refresh':'fixture-session-'+id })
  const call = (path, init={}) => handleMcpOauthRequest(new Request('https://oid'+path, init), env)
  const json = (path, body, id='a') => call(path, {method:'POST',headers:{...auth(id),'content-type':'application/json'},body:JSON.stringify(body)})
  const form = (path, body) => call(path, {method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body)})
  const register = async () => {
    const result = await json('/auth/mcp/clients',{client_name:'Fixture app',redirect_uris:[redirectUri],scopes:['status:read']})
    assert.equal(result.status,201)
    return (await result.json()).client_id
  }
  const authorize = (clientId,extra={}) => call('/auth/mcp/authorize?'+new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',resource,state:'fixture-state-123',code_challenge:challenge,code_challenge_method:'S256',scope:'status:read',...extra}))
  const consent = async clientId => {
    const result = await authorize(clientId)
    assert.equal(result.status,302)
    const requestId = new URL(result.headers.get('location')).searchParams.get('request_id')
    assert.ok(requestId)
    assert.equal(db.prepare('SELECT request_hash FROM mcp_oauth_transactions WHERE request_hash=?').get(hash(requestId)).request_hash, hash(requestId))
    const response = await json('/auth/mcp/consent/respond',{request_id:requestId,decision:'approve'})
    assert.equal(response.status,200)
    const location = new URL((await response.json()).redirect_url)
    assert.equal(location.searchParams.get('iss'),'https://api.otya.site')
    assert.equal(location.searchParams.get('state'),'fixture-state-123')
    assert.equal(location.origin,'https://developer.example')
    const code = location.searchParams.get('code')
    assert.ok(code)
    assert.equal((await json('/auth/mcp/consent/respond',{request_id:requestId,decision:'approve'})).status,410)
    return code
  }
  const redeem = (clientId, code, extra={}) => form('/auth/mcp/token',{grant_type:'authorization_code',client_id:clientId,code,redirect_uri:redirectUri,code_verifier:verifier,resource,...extra})
  const verify = (token, extra={}, useBinding=true) => call('/auth/mcp/verify',{method:'POST',headers:{'content-type':'application/json',...(useBinding?{'x-otya-service':'oend'}:{}),Authorization:'Bearer '+token},body:JSON.stringify({resource,...extra})})
  const refresh = (clientId,token) => form('/auth/mcp/token',{grant_type:'refresh_token',client_id:clientId,refresh_token:token,resource})
  return {db,env,auth,json,form,register,authorize,consent,redeem,verify,refresh,sessions,tokens,call}
}

test('development MCP OAuth flow issues scoped hashed tokens and revokes refresh replay families', async t => {
  const f = await fixture(t)
  const clientId = await f.register()
  const code = await f.consent(clientId)
  assert.equal((await f.redeem(clientId,code,{code_verifier:'z'.repeat(43)})).status,400)
  assert.equal((await f.redeem(clientId,code,{resource:'https://other.example/mcp'})).status,400)
  const issued = await f.redeem(clientId,code)
  assert.equal(issued.status,200)
  const pair = await issued.json()
  assert.equal(pair.scope,'status:read')
  assert.equal(pair.resource,resource)
  assert.equal((await f.redeem(clientId,code)).status,400)
  assert.equal((await f.verify(pair.access_token)).status,200)
  assert.equal((await f.verify(pair.refresh_token)).status,401)
  assert.equal((await f.verify(pair.access_token,{},false)).status,403)
  assert.equal((await f.verify(f.tokens.a)).status,401)
  const rows = f.db.prepare('SELECT token_hash FROM mcp_oauth_tokens').all().map(row=>row.token_hash)
  assert.deepEqual(new Set(rows),new Set([hash(pair.access_token),hash(pair.refresh_token)]))
  const rotated = await f.refresh(clientId,pair.refresh_token)
  assert.equal(rotated.status,200)
  const next = await rotated.json()
  assert.notEqual(next.refresh_token,pair.refresh_token)
  assert.equal((await f.verify(next.access_token)).status,200)
  assert.equal((await f.refresh(clientId,pair.refresh_token)).status,400)
  assert.equal((await f.verify(next.access_token)).status,401)
  assert.equal((await f.refresh(clientId,next.refresh_token)).status,400)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM mcp_oauth_tokens WHERE revoked_at IS NULL').get().n,0)
})

test('MCP OAuth rejects invalid exact redirect, scope and stale session; grants are owner-isolated', async t => {
  const f = await fixture(t)
  const clientId = await f.register()
  assert.equal((await f.authorize(clientId,{redirect_uri:redirectUri+'/other'})).status,400)
  assert.equal((await f.authorize(clientId,{scope:'admin:write'})).status,400)
  const code = await f.consent(clientId)
  const pair = await (await f.redeem(clientId,code)).json()
  const grants = await (await f.call('/auth/mcp/grants',{headers:f.auth('a')})).json()
  assert.equal(grants.grants.length,1)
  const grantId=grants.grants[0].grant_id
  assert.equal((await f.call('/auth/mcp/grants/'+grantId,{method:'DELETE',headers:f.auth('b')})).status,404)
  assert.equal((await f.verify(pair.access_token)).status,200)
  f.sessions.delete('rt:fixture-session-a')
  assert.equal((await f.call('/auth/mcp/grants',{headers:f.auth('a')})).status,401)
  f.sessions.set('rt:fixture-session-a','a')
  assert.equal((await f.call('/auth/mcp/grants/'+grantId,{method:'DELETE',headers:f.auth('a')})).status,200)
  assert.equal((await f.verify(pair.access_token)).status,401)
})

test('pinned HTTPS client metadata identity completes OAuth and reaches the scoped public MCP gateway', async t => {
  const f = await fixture(t)
  const clientId = 'https://developer.example/client-metadata.json'
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, clientId)
    assert.equal(init.redirect, 'manual')
    return Response.json({client_id:clientId,client_name:'Fixture metadata app',redirect_uris:[redirectUri],scope:'status:read',token_endpoint_auth_method:'none'})
  })
  const code = await f.consent(clientId)
  const issued = await f.redeem(clientId,code)
  assert.equal(issued.status,200)
  const pair = await issued.json()
  const auditRows = []
  const keys = []
  const rpc = {jsonrpc:'2.0',id:'fixture-rpc',method:'tools/list',params:{_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}}
  const response = await handleOtyaMcpRequest(new Request('https://api.otya.site/mcp',{ method:'POST',headers:{Authorization:'Bearer '+pair.access_token,'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/list'},body:JSON.stringify(rpc)}), {
    OTYA_MCP_ENABLED:'true',
    AUTH:{ fetch: request => handleMcpOauthRequest(request,f.env) },
    RATE_LIMITER:{limit:async ({key})=>{keys.push(key);return {success:true}}},
    DB:{prepare:()=>({bind:(...values)=>({run:async()=>{auditRows.push(values);return {success:true}}})})},
  })
  assert.equal(response.status,200)
  assert.equal((await response.json()).result.tools[0].name,'otya_public_service_status')
  assert.ok(keys.includes('mcp-client:cimd:'+hash(clientId)))
  assert.equal(auditRows[0][1],clientId)
})

test('OID OAuth rejects oversized form before database work and catches asynchronous storage failure', async t => {
  const f = await fixture(t)
  let storageCalls = 0
  f.env.AUTH_DB = { prepare() { storageCalls++; throw new Error('fixture private error') } }
  const oversized = await f.call('/auth/mcp/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'client_id='+('x'.repeat(9*1024))})
  assert.equal(oversized.status,400)
  assert.equal(storageCalls,0)
  const error = await f.form('/auth/mcp/token',{client_id:'fixture',resource})
  assert.equal(error.status,503)
  assert.deepEqual(await error.json(),{error:'temporarily_unavailable'})
  assert.equal(storageCalls,1)
})

test('OID OAuth rate limit runs before parsing a token request', async t => {
  const f=await fixture(t)
  const keys=[]
  f.env.AUTH_EDGE_RATE_LIMITER={limit:async ({key})=>{keys.push(key);return {success:false}}}
  const request=new Request('https://oid/auth/mcp/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded','CF-Connecting-IP':'192.0.2.1'},body:'client_id=fixture'})
  const response=await handleMcpOauthRequest(request,f.env)
  assert.equal(response.status,503)
  assert.equal(request.bodyUsed,false)
  assert.deepEqual(keys,['mcp-oauth:token-ip:192.0.2.1'])
})
