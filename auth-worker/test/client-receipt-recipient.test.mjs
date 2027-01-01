import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {stripTypeScriptTypes} from 'node:module'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const dir=mkdtempSync(join(tmpdir(),'oid-receipts-'))
let route,signJwt
try {
 const names=['crypto','db','egosms','bounded-json','client-receipt-recipient']
 for(const name of names)writeFileSync(join(dir,name+'.mjs'),stripTypeScriptTypes(read('src/'+name+'.ts'))
   .replace(/from (['"])\.\/(crypto|db|egosms|bounded-json)\1/g,(_,q,p)=>'from '+q+'./'+p+'.mjs'+q))
 route=(await import(pathToFileURL(join(dir,'client-receipt-recipient.mjs')))).handleClientReceiptRecipient
 signJwt=(await import(pathToFileURL(join(dir,'crypto.mjs')))).signJwt
} finally {rmSync(dir,{recursive:true,force:true})}
async function fixture(){
 const sql=new DatabaseSync(':memory:')
 sql.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE users(id TEXT PRIMARY KEY,is_verified INTEGER,phone_number TEXT UNIQUE,phone_verified_at TEXT,phone_verification_method TEXT,email TEXT);
 CREATE TABLE auth_otp_rate_limits(bucket_key TEXT PRIMARY KEY,window_started_at INTEGER,request_count INTEGER,updated_at TEXT);
 INSERT INTO users VALUES('staff',1,NULL,NULL,NULL,'staff@example.invalid'),('customer-a',1,'+256700000001','2026-12-20T09:00:00Z','egosms','a@example.invalid'),('customer-b',1,'+256700000002','2026-12-20T09:00:00Z','egosms','b@example.invalid'),('unverified',0,'+256700000003',NULL,NULL,'u@example.invalid');`)
 sql.exec(read('migrations/20261223_client_receipt_preferences.sql'))
 const DB={prepare(q){let args=[];return {bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)??null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}}}}}}
 const env={AUTH_DB:DB,AUTH_JWT_SECRET:'local-synthetic-test-signing-secret',CLIENT_RECEIPT_SERVICE_TOKEN:'local-synthetic-receipt-service-secret',CLIENT_AUTOMATIC_RECEIPTS_ENABLED:'true'}
 const token=async sub=>signJwt({sub,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+600,email:null},env.AUTH_JWT_SECRET)
 const call=async(path,method,sub,body,headers={},origin='https://oid')=>route(new Request(origin+path,{method,headers:{authorization:'Bearer '+await token(sub),'content-type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),env)
 const pref=(sub,body)=>call('/auth/client/receipts/preference',body===undefined?'GET':'PATCH',sub,body)
 const resolve=(phone,headers={})=>call('/internal/atlas/receipt-recipient','POST','staff',{phone_number:phone,branch_id:'branch'}, {'x-otya-service':'atlas-receipts','x-otya-service-token':env.CLIENT_RECEIPT_SERVICE_TOKEN,...headers})
 return {sql,env,pref,resolve,call}
}
test('opt-in is account-bound; resolution is private, exact, and revocable',async()=>{
 const f=await fixture()
 try{
  assert.deepEqual(await (await f.pref('customer-a')).json(),{ok:true,enabled:false,eligible:true,available:true})
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,null)
  assert.equal((await f.pref('unverified',{enabled:true})).status,403)
  assert.equal((await f.pref('customer-a',{enabled:true,user_id:'customer-b'})).status,400)
  assert.equal((await f.pref('customer-a',{enabled:true})).status,200)
  assert.equal((await f.resolve('+256700000001',{'x-otya-service-token':'incorrect'})).status,403)
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,'customer-a')
  assert.equal((await (await f.resolve('+256700000002')).json()).recipient_subject,null)
  assert.equal((await f.pref('customer-a',{enabled:false})).status,200)
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,null)
  assert.equal(f.sql.prepare('SELECT phone_binding_digest FROM client_receipt_preferences').get().phone_binding_digest,null)
 }finally{f.sql.close()}
})
test('different/recycled number, revoked account and rollout off fail closed',async()=>{
 const f=await fixture()
 try{
  await f.pref('customer-a',{enabled:true})
  f.sql.exec("UPDATE users SET phone_number='+256700000009',phone_verified_at='2026-12-22T09:00:00Z' WHERE id='customer-a'")
  assert.equal((await (await f.resolve('+256700000009')).json()).recipient_subject,null)
  f.sql.exec("UPDATE users SET phone_number='+256700000001',phone_verified_at='2026-12-22T09:00:00Z' WHERE id='customer-b'")
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,null)
  await f.pref('customer-b',{enabled:true})
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,'customer-b')
  f.sql.exec("DELETE FROM users WHERE id='customer-b'")
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,null)
  assert.equal((await f.pref('customer-b')).status,401)
  f.env.CLIENT_AUTOMATIC_RECEIPTS_ENABLED='false'
  assert.equal((await f.resolve('+256700000009')).status,503)
  assert.equal((await f.pref('customer-a',{enabled:true})).status,503)
  assert.equal((await f.pref('customer-a',{enabled:false})).status,200)
 }finally{f.sql.close()}
})
test('rate limits are durable across requests and no raw phone is persisted in quota keys',async()=>{
 const f=await fixture()
 try{
  for(let i=0;i<40;i++)assert.equal((await f.resolve('+256700000001')).status,200)
  assert.equal((await f.resolve('+256700000001')).status,429)
  for(const row of f.sql.prepare('SELECT bucket_key FROM auth_otp_rate_limits').all())assert.match(row.bucket_key,/^[a-f0-9]{64}$/)
 }finally{f.sql.close()}
})
test('only OID-proven phone ownership with a current verified email can enroll or resolve',async()=>{
 const f=await fixture()
 try{
  f.sql.exec("UPDATE users SET phone_verification_method='imported' WHERE id='customer-a'")
  assert.equal((await f.pref('customer-a',{enabled:true})).status,403)
  f.sql.exec("UPDATE users SET phone_verification_method='egosms',phone_verified_at='2099-01-01T00:00:00Z' WHERE id='customer-a'")
  assert.equal((await f.pref('customer-a',{enabled:true})).status,403)
  f.sql.exec("UPDATE users SET phone_verified_at='2026-12-20T09:00:00Z',email=NULL WHERE id='customer-a'")
  assert.equal((await f.pref('customer-a',{enabled:true})).status,403)
  f.sql.exec("UPDATE users SET email='a@example.invalid' WHERE id='customer-a'")
  assert.equal((await f.pref('customer-a',{enabled:true})).status,200)
  f.sql.exec("UPDATE users SET phone_verification_method='imported' WHERE id='customer-a'")
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,null)
  f.sql.exec("UPDATE users SET phone_verification_method='egosms',email=NULL WHERE id='customer-a'")
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,null)
  assert.equal((await f.pref('customer-a',{enabled:false})).status,200)
 }finally{f.sql.close()}
})
test('receipt preference can be withdrawn while disabled and cannot enroll on an unconfigured rollout',async()=>{
 const f=await fixture()
 try{
  assert.equal((await f.pref('customer-a',{enabled:true})).status,200)
  f.env.CLIENT_AUTOMATIC_RECEIPTS_ENABLED=undefined
  assert.equal((await f.pref('customer-b',{enabled:true})).status,503)
  assert.equal((await f.resolve('+256700000001')).status,503)
  assert.equal((await f.pref('customer-a',{enabled:false})).status,200)
  assert.equal(f.sql.prepare('SELECT enabled FROM client_receipt_preferences WHERE user_id=?').get('customer-a').enabled,0)
  assert.match(read('src/production-entrypoint.ts'),/handleClientReceiptRecipient\(request, env\)/)
  assert.match(read('wrangler.toml'),/CLIENT_AUTOMATIC_RECEIPTS_ENABLED = "false"/)
 }finally{f.sql.close()}
})

test('recipient resolution requires the private service origin as well as the token and verified actor',async()=>{
 const f=await fixture()
 try{
  await f.pref('customer-a',{enabled:true})
  const headers={'x-otya-service':'atlas-receipts','x-otya-service-token':f.env.CLIENT_RECEIPT_SERVICE_TOKEN}
  const body={phone_number:'+256700000001',branch_id:'branch'}
  assert.equal((await f.call('/internal/atlas/receipt-recipient','POST','staff',body,headers,'https://otya.invalid')).status,403)
  assert.equal((await f.call('/internal/atlas/receipt-recipient','POST','unverified',body,headers)).status,403)
  assert.equal((await f.call('/internal/atlas/receipt-recipient','POST','staff',body,headers,'http://oid')).status,403)
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,'customer-a')
 }finally{f.sql.close()}
})
test('opt-in writes are bounded and opt-out is always available even after exhaustion',async()=>{
 const f=await fixture()
 try{
  for(let i=0;i<10;i++)assert.equal((await f.pref('customer-a',{enabled:true})).status,200)
  assert.equal((await f.pref('customer-a',{enabled:true})).status,429)
  assert.equal((await f.pref('customer-a',{enabled:false})).status,200)
  assert.equal((await (await f.resolve('+256700000001')).json()).recipient_subject,null)
  assert.equal((await f.pref('customer-b',{enabled:true})).status,200)
 }finally{f.sql.close()}
})
