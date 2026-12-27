import test from 'node:test'
import assert from 'node:assert/strict'
import { handleClientReceiptIdentity } from '../auth-worker/src/client-receipt-identity.ts'
import { readBoundedJsonObject } from '../auth-worker/src/bounded-json.ts'
import { resolveVersionedApiRoute, dispatchVersionedApiRequest } from '../src/lib/api-gateway.mjs'

const secret = 'synthetic-test-secret-' + 'x'.repeat(48)
const env = { OTYA_CLIENT_RECEIPT_IDENTITY_ENABLED: 'true', CLIENT_RECEIPT_SERVICE_TOKEN: secret }
const staff = { id: 'synthetic-staff', email: 'staff@local.invalid', is_verified: 1, phone_number: null, phone_verified_at: null, phone_verification_method: null }
const recipient = { id: 'synthetic-owner', email: 'owner@local.invalid', is_verified: 1, phone_number: '+256700000001', phone_verified_at: '2026-12-27T00:00:00Z', phone_verification_method: 'egosms' }
const ports = {
  authenticate: async request => request.headers.get('authorization') === 'Bearer synthetic-staff' ? staff
    : request.headers.get('authorization') === 'Bearer synthetic-owner' ? recipient : null,
  authenticateService: async (provided, expected) => provided === expected,
  reserve: async () => true,
  read: readBoundedJsonObject,
  findPhoneOwners: async phone => phone === recipient.phone_number ? [recipient] : [],
}
function lookup({ bearer='synthetic-staff', token=secret, service='atlas-receipts', body={phone_number:recipient.phone_number,branch_id:'branch-1'}, suffix='' }={}) {
  return new Request('https://oid.internal/internal/atlas/receipt-recipient'+suffix, {
    method:'POST', headers:{authorization:'Bearer '+bearer,'x-otya-service':service,'x-otya-service-token':token,'content-type':'application/json'},body:JSON.stringify(body),
  })
}
const statusRequest = (bearer='synthetic-owner') => new Request('https://oid.internal/auth/client/onboarding/status',{headers:{authorization:'Bearer '+bearer}})
const handle = (request, overrides={}, config=env) => handleClientReceiptIdentity(request,config,{...ports,...overrides})
test('authoritative status reads fresh OID identity; no address, phone or provider identifier is returned', async()=>{
  const response=await handle(statusRequest())
  assert.equal(response.status,200)
  assert.match(response.headers.get('cache-control'),/no-store/)
  assert.deepEqual(await response.json(),{ok:true,user_id:recipient.id,ready:true,email_verified:true,phone_verified:true})
  assert.deepEqual(await (await handle(statusRequest('synthetic-staff'))).json(),{ok:true,user_id:staff.id,ready:false,email_verified:true,phone_verified:false})
  assert.equal((await handle(statusRequest('invalid'))).status,401)
  assert.equal((await handle(statusRequest(),{authenticate:async()=>({...recipient,phone_verification_method:'unverified'})})).status,200)
  assert.equal((await (await handle(statusRequest(),{authenticate:async()=>({...recipient,phone_verification_method:'unverified'})})).json()).ready,false)
})
test('private Atlas capability accepts only a current verified actor and dedicated service authentication',async()=>{
  assert.deepEqual(await (await handle(lookup())).json(),{ok:true,recipient_subject:recipient.id})
  for(const request of [lookup({service:'other'}),lookup({token:'invalid'})]) assert.equal((await handle(request)).status,403)
  assert.equal((await handle(lookup({bearer:'invalid'}))).status,401)
  assert.equal((await handle(lookup(),{authenticate:async()=>({...staff,is_verified:0})})).status,403)
  assert.equal((await handle(lookup(),{reserve:async()=>false,findPhoneOwners:async()=>assert.fail('lookup after quota denial')})).status,429)
})
test('unverified, ambiguous, mismatched or missing recipient produces the same non-disclosing result',async()=>{
  for(const owners of [[],[recipient,recipient],[{...recipient,is_verified:0}],[{...recipient,phone_number:'+256700000002'}],[{...recipient,phone_verified_at:'invalid'}],[{...recipient,phone_verification_method:'unverified'}]]) {
    const response=await handle(lookup(),{findPhoneOwners:async()=>owners})
    assert.equal(response.status,404)
    assert.deepEqual(await response.json(),{ok:false})
  }
})
test('malformed messages, caller-selected identity, search parameters, disabled flag and backend errors fail closed',async()=>{
  for(const body of [{phone_number:'0700000001',branch_id:'branch-1'},{phone_number:recipient.phone_number,branch_id:'branch-1',user_id:recipient.id},{phone_number:recipient.phone_number,branch_id:'x'.repeat(2048)}]) {
    assert.equal((await handle(lookup({body}),{findPhoneOwners:async()=>assert.fail('invalid lookup')})).status,400)
  }
  assert.equal((await handle(lookup({suffix:'?phone=other'}))).status,404)
  assert.equal((await handle(lookup(),{},{})).status,404)
  assert.equal((await handle(statusRequest(),{},{})).status,404)
  assert.equal((await handle(lookup(),{findPhoneOwners:async()=>{throw new Error('private details')}})).status,503)
})
test('public gateway status uses one shared handler but cannot route the private recipient capability', async()=>{
  const gatewayEnv={AUTH:{fetch:request=>handle(request)}}
  const publicStatus=new Request('https://otya.site/v1/auth/client/onboarding/status',{headers:{authorization:'Bearer synthetic-owner'}})
  assert.equal((await (await dispatchVersionedApiRequest(publicStatus,gatewayEnv)).json()).ready,true)
  assert.equal(resolveVersionedApiRoute('/internal/atlas/receipt-recipient'),null)
  assert.equal(resolveVersionedApiRoute('/v1/internal/atlas/receipt-recipient'),null)
})
test('canonical customer receipt URL forwards only to Atlas and retains the authorized cursor',async()=>{
  let called=0
  const response=await dispatchVersionedApiRequest(new Request('https://otya.site/v1/customer/receipts?after=receipt-1',{
    headers:{authorization:'Bearer synthetic-owner','x-otya-service':'atlas-receipts','x-otya-service-token':secret}
  }),{OPOINT_API:{async fetch(request){
    called++
    assert.equal(request.url,'https://opoint.internal/v1/client/receipts?after=receipt-1')
    assert.equal(request.headers.get('authorization'),'Bearer synthetic-owner')
    assert.equal(request.headers.get('x-otya-service-token'),null)
    return Response.json({receipts:[],nextCursor:null})
  }}})
  assert.equal(called,1)
  assert.deepEqual(await response.json(),{receipts:[],nextCursor:null})
  assert.equal(resolveVersionedApiRoute('/v1/customer/receipts/other'),null)
})
test('new customer phone operations share the OID gateway; retired staff and private paths stay inaccessible',async()=>{
  for(const action of ['request','verify']) {
    const result=await dispatchVersionedApiRequest(new Request('https://otya.site/v1/auth/client/phone/'+action,{
      method:'POST',headers:{authorization:'Bearer synthetic-owner','content-type':'application/json',
        'x-otya-service':'opoint','x-otya-service-token':secret},body:'{}',
    }),{AUTH:{async fetch(request){
      assert.equal(request.url,'https://oid.internal/auth/client/phone/'+action)
      assert.equal(request.headers.get('authorization'),'Bearer synthetic-owner')
      assert.equal(request.headers.has('x-otya-service-token'),false)
      return Response.json({error:'not_available'},{status:404})
    }}})
    assert.equal(result.status,404)
    assert.equal(resolveVersionedApiRoute('/v1/auth/phone/'+action),null)
    assert.equal(resolveVersionedApiRoute('/internal/opoint/phone/'+action),null)
  }
})
