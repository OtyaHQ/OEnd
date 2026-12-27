import test from 'node:test'
import assert from 'node:assert/strict'
import { createCustomerPushProvider } from '../src/lib/customer-push-provider.mjs'

const never=async()=>assert.fail('unselected transport accessed')
const fcm={enabled:true,environment:'staging',projectId:'otya-client-staging',packageName:'com.otya.client',getAccessToken:async()=> 'synthetic-access-token'}
const appwrite={enabled:true,environment:'staging',projectId:'otya-client-staging',getMessagingKey:async()=> 'x'.repeat(64)}
const device={product:'otya-client',environment:'staging',projectId:'otya-client-staging',packageName:'com.otya.client',active:true,pushAllowed:true,token:'synthetic-registration-token',appwriteTargetId:'synthetic-target'}

test('disabled, conflicting and missing provider configurations never access credentials or network',async()=>{
 const f={...fcm,getAccessToken:never,fetchImpl:never}
 const a={...appwrite,getMessagingKey:never,fetchImpl:never}
 assert.equal((await createCustomerPushProvider({fcm:f,appwrite:a})(device,'event')).status,'disabled')
 for (const mode of ['direct-fcm','appwrite-fcm','unknown']) {
  assert.equal((await createCustomerPushProvider({mode,fcm:f,appwrite:a})(device,'event')).status,'configuration_required')
 }
 assert.equal((await createCustomerPushProvider({mode:'direct-fcm',appwrite:a})(device,'event')).status,'configuration_required')
})
test('direct FCM uses just the selected provider and never falls back after ambiguous delivery',async()=>{
 let calls=0
 const send=createCustomerPushProvider({mode:'direct-fcm',fcm:{...fcm,fetchImpl:async()=>{calls++;throw Error('ambiguous')}},appwrite:{...appwrite,enabled:false,getMessagingKey:never,fetchImpl:never}})
 assert.equal((await send(device,'../bad')).status,'skipped')
 assert.equal((await send(device,'event')).status,'unknown')
 assert.equal(calls,1)
})
test('Appwrite stays optional and never invokes direct FCM after ambiguous delivery',async()=>{
 let calls=0
 const send=createCustomerPushProvider({mode:'appwrite-fcm',appwrite:{...appwrite,fetchImpl:async()=>{calls++;return new Response(null,{status:503})}},fcm:{...fcm,enabled:false,getAccessToken:never,fetchImpl:never}})
 assert.equal((await send(device,'event')).status,'unknown')
 assert.equal(calls,1)
})
