import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveVersionedApiRoute,dispatchVersionedApiRequest} from '../src/lib/api-gateway.mjs'
test('customer history maps exactly to the private Atlas binding, retaining bearer but never trusting injected scope',async()=>{
  assert.equal(resolveVersionedApiRoute('/v1/client/receipts').binding,'OPOINT_API')
  assert.equal(resolveVersionedApiRoute('/v1/client/receipts/other'),null)
  let outgoing
  const response=await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/client/receipts',{
    headers:{authorization:'Bearer synthetic', 'x-company-id':'other', 'x-otya-service':'staff'}
  }),{OPOINT_API:{fetch:async request=>{outgoing=request;return Response.json({data:[],hasMore:false})}}})
  assert.equal(response.status,200)
  assert.equal(new URL(outgoing.url).pathname,'/v1/client/receipts')
  assert.equal(outgoing.headers.get('authorization'),'Bearer synthetic')
  assert.equal(outgoing.headers.get('x-company-id'),null)
  assert.notEqual(outgoing.headers.get('x-otya-service'),'staff')
  assert.match(response.headers.get('cache-control'),/no-store/)
})

test('there is no customer wallet API or staff namespace alias for customer receipts',async()=>{
  const paths=['/v1/client/wallet','/v1/client/balance','/v1/client/transfers','/v1/client/top-up','/v1/client/withdrawals','/v1/client/wallet/history','/v1/opoint/client/receipts','/v1/opoint/client/wallet']
  for(const path of paths){
    assert.equal(resolveVersionedApiRoute(path),null)
    const result=await dispatchVersionedApiRequest(new Request('https://api.otya.site'+path),{OPOINT_API:{fetch:async()=>{throw new Error('must not reach Atlas')}}})
    assert.equal(result.status,404)
  }
})
test('customer checkout proof uses canonical scoped route and never accepts caller staff headers',async()=>{
 let sent
 const response=await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/client/receipt-pairing',{
  method:'POST',headers:{authorization:'Bearer synthetic','content-type':'application/json','x-branch-id':'bad','x-company-id':'bad'},body:'{}'
 }),{OPOINT_API:{fetch:async request=>{sent=request;return Response.json({code:'a'.repeat(32),expiresInSeconds:300},{status:201})}}})
 assert.equal(response.status,201)
 assert.equal(new URL(sent.url).pathname,'/v1/client/receipt-pairing')
 assert.equal(sent.headers.get('x-branch-id'),null)
 assert.equal(sent.headers.get('x-company-id'),null)
 assert.equal(await sent.text(),'{}')
 assert.equal(resolveVersionedApiRoute('/v1/opoint/client/receipt-pairing'),null)
})
