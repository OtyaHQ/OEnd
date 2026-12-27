import test from 'node:test'
import assert from 'node:assert/strict'
import { handleAppwriteSession, handleAppwriteWebhook, appwriteSubject, authorizeAppwriteBridgeRequest } from '../src/appwrite-bridge.ts'

const project = 'otya-client-staging'
const secret = 'synthetic-test-only-'.padEnd(64, 'x')
const env = { OTYA_APPWRITE_ENVIRONMENT: 'staging', OTYA_APPWRITE_PROJECT_ID: project,
  OTYA_APPWRITE_BRIDGE_ENABLED: 'true', OTYA_APPWRITE_IDENTITY_KEY: secret,
  OTYA_APPWRITE_WEBHOOK_ENABLED: 'true', OTYA_APPWRITE_WEBHOOK_SECRET: secret }
const req = () => new Request('https://oid.internal/auth/appwrite/session', { method: 'POST' })
const id = await appwriteSubject(project, 'oid-synthetic-fixture')
const deps = { authorize: async () => 'oid-synthetic-fixture', reserve: async () => true }
const responseUser = () => Response.json({ $id: id, status: true, email: '', phone: '' })
const responseToken = () => Response.json({ $id:'synthetic-token', userId:id, secret:'a'.repeat(32),
  expire: new Date(Date.now() + 60000).toISOString() }, {status:201})
test('environment isolation, disabled and unauthorized route never calls Appwrite', async () => {
  const fetchImpl = () => { assert.fail('unexpected network call') }
  const cases = [
    [{ ...env, OTYA_APPWRITE_BRIDGE_ENABLED: 'false' }, deps, 404],
    [env, { ...deps, authorize: async () => null }, 401],
    [env, { ...deps, reserve: async () => false }, 429],
    [{ ...env, OTYA_APPWRITE_ENVIRONMENT: 'production' }, deps, 503],
    [{ ...env, OTYA_APPWRITE_IDENTITY_KEY: undefined }, deps, 503],
  ]
  for (const [config, d, expected] of cases) {
    assert.equal((await handleAppwriteSession(req(), config, { ...d, fetchImpl })).status, expected)
  }
  assert.notEqual(id, await appwriteSubject('6b30a85b0007421613d7','oid-synthetic-fixture'))
  assert.equal(id.length,36)
})
test('provisioning sends no email, phone or password; bridge token is short-lived and scoped', async () => {
  const calls=[]
  const fetchImpl=async(url,options)=>{
    calls.push([url,options])
    if(calls.length===1)return new Response('',{status:404})
    if(calls.length===2)return responseUser()
    return responseToken()
  }
  const r=await handleAppwriteSession(req(),env,{...deps,fetchImpl})
  assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store, max-age=0')
  const body=await r.json(); assert.equal(body.token_id,'synthetic-token')
  assert.equal(body.project_id,project); assert.equal(body.secret,'a'.repeat(32))
  assert.deepEqual(JSON.parse(calls[1][1].body),{userId:id})
  assert.deepEqual(JSON.parse(calls[2][1].body),{length:32,expire:60})
  for(const [url,options] of calls) {
    assert.equal(new URL(url).origin,'https://fra.cloud.appwrite.io')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers['X-Appwrite-Project'],project)
  }
  assert.ok(!JSON.stringify(body).includes(secret))
})
test('provisioning race is safely read back; no duplicate token request',async()=>{
  let n=0
  const r=await handleAppwriteSession(req(),env,{...deps,fetchImpl:async()=>{
    n++;if(n===1)return new Response('',{status:404});if(n===2)return new Response('',{status:409})
    return n===3?responseUser():responseToken()
  }})
  assert.equal(r.status,200);assert.equal(n,4)
})
test('rejects independently credentialed, wrong-user, expired, malformed or oversized provider data',async()=>{
  for(const user of [{ $id:id,status:true,email:'someone@example.test',phone:'' },
    { $id:'someone-else',status:true,email:'',phone:'' }]){
    let n=0;const r=await handleAppwriteSession(req(),env,{...deps,fetchImpl:async()=>{n++;return Response.json(user)}})
    assert.equal(r.status,503);assert.equal(n,1)
  }
  for(const token of [
    { $id:'token',userId:'wrong-user',secret:'a'.repeat(32),expire:new Date(Date.now()+60000).toISOString() },
    { $id:'token',userId:id,secret:'a'.repeat(32),expire:new Date(Date.now()-1000).toISOString() },
    { $id:'token',userId:id,secret:'a'.repeat(6),expire:new Date(Date.now()+60000).toISOString() },
  ]){
    let n=0;const r=await handleAppwriteSession(req(),env,{...deps,fetchImpl:async()=>++n===1?responseUser():Response.json(token)})
    assert.equal(r.status,503);assert.equal(n,2)
    assert.ok(!(await r.text()).includes('token'))
  }
  const oversized=await handleAppwriteSession(req(),env,{...deps,fetchImpl:async()=>new Response('x'.repeat(33000))})
  assert.equal(oversized.status,503)
})
const now=Date.now(), delivery='delivery-test-1', payload={ $id:'otya-'+'b'.repeat(30),providerType:'push',status:'sent',data:{private:'not recorded'} };
async function callback({body=JSON.stringify(payload),stamp=String(Math.floor(now/1000)),signBody=body,deliveryId=delivery}={}){
  const encoder=new TextEncoder()
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const mac=await crypto.subtle.sign('HMAC',key,encoder.encode(deliveryId+'.'+stamp+'.'+signBody))
  return new Request('https://oid.internal/internal/webhooks/appwrite',{method:'POST',body,
    headers:{'x-appwrite-webhook-delivery-id':deliveryId,'x-appwrite-webhook-timestamp':stamp,
      'x-appwrite-webhook-signature-256':'sha256='+Buffer.from(mac).toString('hex')}})
}
test('signed callback records only minimal evidence; invalid, stale and oversized events fail closed',async()=>{
  const records=[]; const record=async e=>records.push(e)
  assert.equal((await handleAppwriteWebhook(await callback(),env,record,now)).status,200)
  assert.deepEqual(records,[{deliveryId:delivery,messageId:payload.$id,status:'sent'}])
  assert.equal((await handleAppwriteWebhook(await callback({signBody:'tampered'}),env,record,now)).status,401)
  assert.equal((await handleAppwriteWebhook(await callback({stamp:String(Math.floor(now/1000)-301)}),env,record,now)).status,401)
  assert.equal((await handleAppwriteWebhook(await callback({body:'x'.repeat(33000)}),env,record,now)).status,400)
  assert.equal((await handleAppwriteWebhook(await callback({body:JSON.stringify({...payload,$id:'other'})}),env,record,now)).status,200)
  assert.equal(records.length,1)
  assert.equal((await handleAppwriteWebhook(await callback(),{...env,OTYA_APPWRITE_WEBHOOK_ENABLED:'false'},record,now)).status,404)
  assert.equal((await handleAppwriteWebhook(await callback(),env,async()=>{throw Error('storage down')},now)).status,503)
})

test('OID exchange requires the correct live refresh credential and current verified account',async()=>{
  const subject='oid-fixture-2'
  const auth={verifyBearer:async t=>t==='verified-oid-access'?subject:null,
    refreshOwner:async r=>r==='a'.repeat(64)?subject:null,
    eligibleAccount:async s=>s===subject}
  const request=(body,token='verified-oid-access')=>new Request('https://oid.internal/auth/appwrite/session',{
    method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)})
  assert.equal(await authorizeAppwriteBridgeRequest(request({refresh_token:'a'.repeat(64)}),auth),subject)
  for(const r of [request({refresh_token:'a'.repeat(64)},'forged'),request({refresh_token:'b'.repeat(64)}),
    request({refresh_token:'a'.repeat(64),user_id:'another'}),request({refresh_token:'a'.repeat(4096)})]){
    assert.equal(await authorizeAppwriteBridgeRequest(r,auth),null)
  }
  assert.equal(await authorizeAppwriteBridgeRequest(request({refresh_token:'a'.repeat(64)}),{...auth,refreshOwner:async()=>null}),null)
  assert.equal(await authorizeAppwriteBridgeRequest(request({refresh_token:'a'.repeat(64)}),{...auth,refreshOwner:async()=> 'other'}),null)
  assert.equal(await authorizeAppwriteBridgeRequest(request({refresh_token:'a'.repeat(64)}),{...auth,eligibleAccount:async()=>false}),null)
})
