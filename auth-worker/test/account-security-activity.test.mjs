import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {stripTypeScriptTypes} from 'node:module'
test('real security activity returns only authenticated account-linked allowlisted events, never secrets',async()=>{
 const out=mkdtempSync(join(tmpdir(),'oid-security-activity-'))
 const db=new DatabaseSync(':memory:')
 try{
  for(const n of ['crypto','account-security-activity','security-events']){
    const file=readFileSync(new URL('../src/'+n+'.ts',import.meta.url),'utf8')
    writeFileSync(join(out,n+'.mjs'),stripTypeScriptTypes(file,{mode:'transform'}).replace(/from (['"])\.\/crypto\1/g,(_,q)=>'from '+q+'./crypto.mjs'+q))
  }
  const {signJwt}=await import(pathToFileURL(join(out,'crypto.mjs')).href)
  const {handleAccountSecurityActivity:handle}=await import(pathToFileURL(join(out,'account-security-activity.mjs')).href)
  const {recordAuthSecurityEvent,authSecurityEventType}=await import(pathToFileURL(join(out,'security-events.mjs')).href)
  assert.equal(authSecurityEventType('/auth/admin/untrusted-user-data'),'admin_auth')
  assert.equal(authSecurityEventType('/auth/telegram/untrusted-user-data'),'telegram_auth')
  db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,is_verified INTEGER); INSERT INTO users VALUES ('a',1),('b',1),('unverified',0)")
  db.exec(readFileSync(new URL('../migrations/20260912_auth_security_events.sql',import.meta.url),'utf8'))
  const env={AUTH_JWT_SECRET:'synthetic-test-secret',AUTH_DB:{prepare(sql){const stmt=db.prepare(sql);return{bind(...args){return{async first(){return stmt.get(...args)??null},async all(){return {results:stmt.all(...args)}},async run(){return stmt.run(...args)}}}}}}}
  const now=Math.floor(Date.now()/1000)
  const jwt=(sub,exp=now+1000)=>signJwt({sub,email:null,iat:now-10,exp},env.AUTH_JWT_SECRET)
  const logged=async(sub,kind='/auth/login')=>recordAuthSecurityEvent(new Request('https://oid.invalid'+kind,{headers:{'cf-ray':'private-personal-string'}}),Response.json({user:{id:sub},refresh_token:'never-return-this'}),env)
  await logged('a');await logged('b');await logged('a','/auth/google')
  db.exec("INSERT INTO auth_security_events(event_type,user_id,status,http_status,request_id) VALUES ('admin_sensitive_route','a','success',200,'secret'),('password_login',NULL,'denied',401,'secret'),('password_login','a','denied',401,'secret')")
  const base='https://oid.invalid/auth/account/security/activity'
  const call=async(sub='a',suffix='',method='GET',token)=>handle(new Request(base+suffix,{method,headers:{authorization:'Bearer '+(token??await jwt(sub))}}),env)
  const r=await call()
  let body=await r.json()
  assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(body.coverage,'account_linked_success_events_only')
  assert.deepEqual(body.events.map(x=>x.event),['google_login','password_login'])
  assert.ok(!JSON.stringify(body).includes('secret'));assert.equal(db.prepare("SELECT COUNT(*) AS n FROM auth_security_events WHERE request_id='private-personal-string'").get().n,0)
  assert.deepEqual((await (await call('b')).json()).events.map(x=>x.event),['password_login'])
  assert.equal((await call('a','?user_id=b')).status,400)
  assert.equal((await call('a','','POST')).status,405)
  assert.equal((await call('unverified')).status,403)
  assert.equal((await call('deleted')).status,401)
  assert.equal((await call('a','','GET','bad-token')).status,401)
  assert.equal((await call('a','','GET',await jwt('a',now-1))).status,401)
  for(let i=0;i<54;i++)await logged('a')
  body=await (await call()).json();assert.equal(body.events.length,50);assert.equal(body.hasMore,true)
  db.exec('DROP TABLE auth_security_events')
  assert.equal((await call()).status,503)
 }finally{db.close();rmSync(out,{recursive:true,force:true})}
})
