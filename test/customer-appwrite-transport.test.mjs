import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import {createCustomerAppwriteTransport} from '../src/lib/customer-appwrite-transport.mjs'
const projectId='otya-client-staging',environment='staging',key='x'.repeat(64)
const device={product:'otya-client',environment,projectId,active:true,pushAllowed:true,appwriteTargetId:'test-target'}
const options={enabled:true,projectId,environment,getMessagingKey:async()=>key}
test('disabled, mismatched, opted out and invalid event paths never contact provider',async()=>{
 const fetchImpl=()=>assert.fail('unexpected network')
 assert.equal((await createCustomerAppwriteTransport({...options,enabled:false,fetchImpl})(device,'event')).status,'disabled')
 assert.equal((await createCustomerAppwriteTransport({...options,environment:'production',fetchImpl})(device,'event')).status,'configuration_required')
 for(const d of [{...device,active:false},{...device,pushAllowed:false},{...device,appwriteTargetId:'../bad'}]){
  assert.equal((await createCustomerAppwriteTransport({...options,fetchImpl})(d,'event')).status,'skipped')
 }
})
test('uses a single target and opaque stable message ID; no receipt or identity data leaves Otya',async()=>{
 const payloads=[]
 const sender=createCustomerAppwriteTransport({...options,fetchImpl:async(url,options)=>{
  assert.equal(url,'https://fra.cloud.appwrite.io/v1/messaging/messages/push');assert.equal(options.redirect,'error')
  payloads.push(JSON.parse(options.body));return new Response(null,{status:201})
 }})
 const a=await sender({...device,phone:'+256000000000',amount:9000},'event')
 const b=await sender(device,'event')
 const c=await sender(device,'different')
 assert.equal(a.status,'accepted');assert.equal(a.messageId,b.messageId);assert.notEqual(a.messageId,c.messageId)
 assert.deepEqual(payloads[0],{messageId:a.messageId,targets:['test-target'],title:'Otya',body:'You have an update. Open Otya to view it.',data:{kind:'inbox_refresh'},priority:'normal',draft:false})
})
test('ambiguous provider outcomes and duplicate IDs never trigger automatic fallback',async()=>{
 for(const result of [{status:409,want:'unknown'},{status:503,want:'unknown'},{status:429,want:'retry_later'},{status:403,want:'configuration_required'}]){
  let calls=0
  const sender=createCustomerAppwriteTransport({...options,fetchImpl:async()=>{calls++;return new Response(null,{status:result.status})}})
  assert.equal((await sender(device,'event')).status,result.want);assert.equal(calls,1)
 }
})

// Keep one customer sender; legacy release push is a distinct contract.
test('direct customer FCM implementation and dedicated direct credential helper stay retired',()=>{
 for(const path of ['../src/lib/customer-fcm-transport.mjs','../src/lib/customer-fcm-credentials.mjs']){
  assert.equal(existsSync(new URL(path,import.meta.url)),false,path)
 }
})
