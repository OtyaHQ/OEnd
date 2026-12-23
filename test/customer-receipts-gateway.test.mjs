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
