import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const source = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const moduleUrl = raw => 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(raw, { mode:'transform' })).toString('base64')
const storeUrl = moduleUrl(source('refresh-token-store.ts'))
const { createRefreshSafeKv, refreshTokenDigest, refreshTokenSessionId, revokeAllRefreshSessions } = await import(storeUrl)
const sessionsUrl = moduleUrl(source('session-manager.ts')
  .replace("'./refresh-token-store'", JSON.stringify(storeUrl))
  .replace("import { verifyJwt } from './crypto'", "const verifyJwt = async token => token === 'fixture-auth' ? { sub:'u1' } : null"))
const { touchSessionFromRefresh, handleSessionRoute } = await import(sessionsUrl)

function fixture(pageSize = 2) {
  const values = new Map()
  const writes = []
  const deletions = []
  const kv = {
    async get(key) { return values.get(key) ?? null },
    async put(key,value,opts) { writes.push({ key,opts }); values.set(key,value) },
    async delete(key) { deletions.push(key); values.delete(key) },
    async list({ prefix='',cursor } = {}) {
      const keys = [...values.keys()].filter(key => key.startsWith(prefix)).sort()
      const offset = Number(cursor || 0)
      const page = keys.slice(offset, offset + pageSize).map(name => ({name}))
      const end = offset + page.length
      return { keys: page, list_complete: end >= keys.length, ...(end < keys.length ? {cursor: String(end)} : {}) }
    },
  }
  return { kv, safe: createRefreshSafeKv(kv), values, writes, deletions }
}
const start = Date.now() - 8*24*3600*1000
const record = (id,digest,userId='u1') => JSON.stringify({
  id,userId,tokenDigest:digest,createdAt:new Date(start).toISOString(),
  lastUsedAt:new Date(start).toISOString(),tokenRenewedAt:new Date(start).toISOString(),
})
async function seed(f, token, { indexed=true, legacy=false, user='u1' }={}) {
  const digest = await refreshTokenDigest(token)
  const id = digest.slice(0,32)
  const key = legacy ? 'rt:' + token : 'rt2:' + digest
  f.values.set(key,user)
  if (indexed) f.values.set(legacy ? 'rt_user:' + user + ':' + token : 'rt_user2:' + user + ':' + digest,'1')
  f.values.set('auth_session:' + user + ':' + id, legacy
    ? JSON.stringify({...JSON.parse(record(id,digest,user)),tokenDigest:undefined,refreshToken:token}) : record(id,digest,user))
  f.values.set('auth_session_token:' + id,JSON.stringify({userId:user,id}))
  return {digest,id,key}
}

test('refresh touch never writes a credential or extends its original lifetime', async () => {
  const f=fixture()
  const {id,key}=await seed(f,'test-token')
  // Simulate another location returning stale session metadata after credential deletion.
  f.values.delete(key)
  await touchSessionFromRefresh(new Request('https://fixture.test/auth/refresh'), 'test-token', {AUTH_KV:f.safe})
  assert.equal(f.values.has(key),false)
  assert.equal(f.writes.length,1)
  assert.equal(f.writes[0].key,'auth_session:u1:'+id)
  assert.ok(f.writes[0].opts.expirationTtl <= 22*24*3600)
  assert.equal(JSON.parse(f.values.get('auth_session:u1:'+id)).tokenRenewedAt,new Date(start).toISOString())
})

test('shared revocation enumerates every page before mutating and handles legacy/current and orphaned metadata', async () => {
  const f=fixture(2)
  const rows=await Promise.all([
    seed(f,'legacy-1',{legacy:true}),seed(f,'legacy-2',{legacy:true}),
    seed(f,'current-1'),seed(f,'current-2'),seed(f,'orphan-current',{indexed:false}),
    seed(f,'orphan-legacy',{indexed:false,legacy:true}),
  ])
  const unrelated=await seed(f,'other',{user:'u2'})
  const result=await revokeAllRefreshSessions(f.safe,'u1')
  assert.equal(result,rows.length)
  for (const row of rows) {
    assert.equal(f.values.has(row.key),false)
    assert.equal(f.values.has('auth_session:u1:'+row.id),false)
    assert.equal(f.values.has('auth_session_token:'+row.id),false)
  }
  assert.equal(f.values.get(unrelated.key),'u2')
  assert.ok(![...f.values.keys()].some(key=>key.startsWith('rt_user:u1:')||key.startsWith('rt_user2:u1:')))
})

test('malformed/repeated list cursor fails closed before token deletion', async () => {
  const f=fixture()
  const { key }=await seed(f,'test-key')
  f.kv.list=async ({prefix})=>prefix.startsWith('rt_user')?{keys:[],list_complete:false,cursor:'same'}:{keys:[],list_complete:true}
  await assert.rejects(revokeAllRefreshSessions(f.safe,'u1'),/pagination did not advance/)
  assert.equal(f.values.get(key),'u1')
})

test('account-wide session route also revokes tokens with no visible session metadata', async () => {
  const f=fixture()
  const {id,key}=await seed(f,'no-metadata')
  f.values.delete('auth_session:u1:'+id)
  f.values.delete('auth_session_token:'+id)
  const response=await handleSessionRoute(new Request('https://fixture.test/auth/sessions/revoke-all',{method:'POST',headers:{Authorization:'Bearer fixture-auth'}}),{AUTH_KV:f.safe,AUTH_JWT_SECRET:'test'})
  assert.deepEqual(await response.json(),{ok:true,revoked:1})
  assert.equal(f.values.has(key),false)
})

test('malformed session deletion is rejected as a client error', async () => {
  for(const body of ['null','{"session_id":{}}','{"session_id":"not-a-key"}']) {
    const f=fixture()
    const response=await handleSessionRoute(new Request('https://fixture.test/auth/sessions',{method:'DELETE',headers:{Authorization:'Bearer fixture-auth','Content-Type':'application/json'},body}),{AUTH_KV:f.safe,AUTH_JWT_SECRET:'test'})
    assert.equal(response.status,400)
    assert.equal(f.deletions.length,0)
  }
})
