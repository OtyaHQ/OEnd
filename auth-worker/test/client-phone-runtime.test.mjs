// Exercises the actual OID OTP engine and SQL using synthetic SQLite and a
// stubbed transport; no account, SMS wallet, or external service is contacted.
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
const sourceRoot = new URL('../src/', import.meta.url).href
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(sourceRoot) && /^\.\/[a-z0-9-]+$/.test(specifier)) {
      return nextResolve(specifier + '.ts', context)
    }
    return nextResolve(specifier, context)
  },
})
const { handleSecurePhoneRoute } = await import('../src/secure-phone.ts')
const { signJwt } = await import('../src/crypto.ts')
hooks.deregister()

const phone = '+256700000001'
const subjects = ['synthetic-customer', 'synthetic-other', 'synthetic-unverified']
const refreshes = ['a','b','c'].map(x=>x.repeat(64))
function fixture(t, options={}) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,is_verified INTEGER,phone_number TEXT UNIQUE,
    phone_verified_at TEXT,phone_verification_method TEXT,updated_at TEXT);
    INSERT INTO users VALUES ('synthetic-customer','customer@local.invalid',1,NULL,NULL,NULL,NULL),
      ('synthetic-other','other@local.invalid',1,NULL,NULL,NULL,NULL),
      ('synthetic-unverified','unverified@local.invalid',0,NULL,NULL,NULL,NULL);
    CREATE TABLE auth_otp_rate_limits(bucket_key TEXT PRIMARY KEY,window_started_at INTEGER,request_count INTEGER,updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE phone_verification_challenges(user_id TEXT PRIMARY KEY,challenge_id TEXT,phone_number TEXT,code_digest TEXT,
      attempt_count INTEGER,expires_at TEXT,status TEXT,provider_status TEXT,provider_tracking_code TEXT,delivery_status TEXT,delivery_at TEXT,created_at TEXT,consumed_at TEXT);
    CREATE TABLE egosms_delivery_receipts(tracking_code TEXT,recipient_digest TEXT,provider_status TEXT,provider_delivery_at TEXT);`)
  const owned = new WeakMap()
  const queries = []
  function prepare(sql, args=[]) {
    const st={bind(...values){return prepare(sql,values)},async first(){return sqlite.prepare(sql).get(...args)??null},
      async run(){const result=sqlite.prepare(sql).run(...args);return {meta:{changes:Number(result.changes)}}},
      async all(){return {results:sqlite.prepare(sql).all(...args)}}}
    owned.set(st,{sql,args})
    return st
  }
  const db={prepare(sql){queries.push(sql);return prepare(sql)},async batch(statements){
    sqlite.exec('BEGIN IMMEDIATE')
    try{const results=statements.map(st=>{const {sql,args}=owned.get(st);return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}});sqlite.exec('COMMIT');return results}
    catch(error){sqlite.exec('ROLLBACK');throw error}
  }}
  const sessionOwners = new Map(refreshes.map((value,index)=>['rt:'+value,subjects[index]]))
  const signedFixture = 'test-only-' + 'z'.repeat(64)
  const env = {AUTH_DB:db,AUTH_JWT_SECRET:signedFixture,AUTH_KV:{get:async key=>sessionOwners.get(key)??null},
    OTYA_CLIENT_PHONE_VERIFICATION_ENABLED:'true',OTYA_CLIENT_PHONE_HOURLY_LIMIT:'3',OTYA_CLIENT_PHONE_DAILY_LIMIT:'6',
    EGOSMS_ENABLED:'true',EGOSMS_WEBHOOK_PATH_TOKEN:'d'.repeat(64),EGOSMS_USERNAME:'fixture-user',EGOSMS_PASSWORD:'fixture-password',...options}
  const outbound=[]
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    assert.equal(url,'https://comms.egosms.co/api/v1/json/')
    const body=JSON.parse(init.body)
    assert.equal(body.method,'SendSms')
    const msg=body.msgdata[0]
    const code=/verification code is ([A-Z][0-9]{4})\./.exec(msg.message)?.[1]
    assert.ok(code)
    outbound.push({code,number:msg.number})
    return Response.json({Status:'OK',MsgFollowUpUniqueCode:'fixture-'+outbound.length})
  })
  t.after(()=>sqlite.close())
  async function call(action,payload,index=0,override={},base='/auth/client/phone/') {
    const now=Math.floor(Date.now()/1000)
    const bearer=await signJwt({sub:subjects[index],email:'fixture@local.invalid',iat:now,exp:now+600},signedFixture)
    const req=new Request('https://oid.internal'+base+action,{method:'POST',
      headers:{authorization:'Bearer '+bearer,'content-type':'application/json','CF-Connecting-IP':'192.0.2.'+(index+1)},
      body:JSON.stringify({...payload,refresh_token:payload.refresh_token??refreshes[index]})})
    return handleSecurePhoneRoute(req,{...env,...override})
  }
  return {call,sqlite,outbound,queries,sessionOwners,env}
}
test('customer phone enrollment is disabled by default, requires verified email and a matching live refresh credential',async t=>{
  const f=fixture(t)
  for(const [overrides,status] of [[{OTYA_CLIENT_PHONE_VERIFICATION_ENABLED:'false'},404],[{EGOSMS_ENABLED:'false'},503],[{OTYA_CLIENT_PHONE_HOURLY_LIMIT:'0'},503],[{OTYA_CLIENT_PHONE_DAILY_LIMIT:'999'},503]]) {
    assert.equal((await f.call('request',{phone_number:phone},0,overrides)).status,status)
  }
  assert.equal((await f.call('request',{phone_number:phone},2)).status,403)
  assert.equal((await f.call('request',{phone_number:phone,refresh_token:refreshes[1]})).status,403)
  f.sessionOwners.delete('rt:'+refreshes[0])
  assert.equal((await f.call('request',{phone_number:phone})).status,403)
  assert.equal(f.outbound.length,0)
  assert.equal((await f.call('request',{phone_number:phone},0,{},'/auth/phone/')).status,404)
  assert.equal((await f.call('request',{phone_number:phone},0,{},'/internal/opoint/phone/')).status,403)
})
test('verified customer uses the actual OID challenge, consumes it atomically and cannot replace a verified number',async t=>{
  const f=fixture(t)
  const response=await f.call('request',{phone_number:phone})
  assert.equal(response.status,202)
  assert.equal(f.outbound.length,1)
  assert.equal(f.outbound[0].number,phone.slice(1))
  const row=f.sqlite.prepare('SELECT code_digest,status FROM phone_verification_challenges').get()
  assert.match(row.code_digest,/^hmac-sha256:[a-f0-9]{64}$/)
  assert.equal(row.code_digest.includes(f.outbound[0].code),false)
  assert.equal(row.status,'PENDING')
  assert.equal(f.queries.some(q=>q.includes('WHERE phone_number=? AND id<>?')),false)
  const bad=f.outbound[0].code==='Z9999'?'Z9998':'Z9999'
  const wrong=await f.call('verify',{otp:bad})
  assert.equal(wrong.status,400)
  assert.equal((await wrong.json()).code,'INVALID_PHONE_CODE')
  const verified=await f.call('verify',{otp:f.outbound[0].code})
  assert.equal(verified.status,200)
  assert.equal((await verified.json()).status,'verified')
  const linked=f.sqlite.prepare('SELECT phone_number,phone_verification_method,phone_verified_at FROM users WHERE id=?').get(subjects[0])
  assert.equal(linked.phone_number,phone)
  assert.equal(linked.phone_verification_method,'egosms')
  assert.ok(linked.phone_verified_at)
  assert.equal(f.sqlite.prepare('SELECT status FROM phone_verification_challenges').get().status,'CONSUMED')
  assert.equal((await f.call('verify',{otp:f.outbound[0].code})).status,400)
  assert.equal((await f.call('request',{phone_number:'+256700000002'})).status,409)
  assert.equal(f.outbound.length,1)
})
test('occupied phone is not a lookup oracle; possession cannot steal an existing account binding',async t=>{
  const f=fixture(t)
  f.sqlite.prepare("UPDATE users SET phone_number=?,phone_verified_at=datetime('now'),phone_verification_method='egosms' WHERE id=?").run(phone,subjects[1])
  assert.equal((await f.call('request',{phone_number:phone})).status,202)
  assert.equal(f.outbound.length,1)
  assert.equal(f.queries.some(q=>q.includes('WHERE phone_number=? AND id<>?')),false)
  const verify=await f.call('verify',{otp:f.outbound[0].code})
  assert.equal(verify.status,409)
  assert.equal((await verify.json()).code,'PHONE_LINK_REQUIRES_RECOVERY')
  assert.equal(f.sqlite.prepare('SELECT phone_number FROM users WHERE id=?').get(subjects[0]).phone_number,null)
  assert.equal(f.sqlite.prepare('SELECT phone_number FROM users WHERE id=?').get(subjects[1]).phone_number,phone)
})
test('global wallet quota protects against different verified accounts; revocation prevents verification',async t=>{
  const f=fixture(t,{OTYA_CLIENT_PHONE_HOURLY_LIMIT:'1',OTYA_CLIENT_PHONE_DAILY_LIMIT:'2'})
  assert.equal((await f.call('request',{phone_number:phone})).status,202)
  assert.equal((await f.call('request',{phone_number:'+256700000002'},1)).status,429)
  assert.equal(f.outbound.length,1)
  f.sessionOwners.delete('rt:'+refreshes[0])
  assert.equal((await f.call('verify',{otp:f.outbound[0].code})).status,403)
  assert.equal(f.sqlite.prepare('SELECT phone_number FROM users WHERE id=?').get(subjects[0]).phone_number,null)
})
