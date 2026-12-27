// Exact companion checkout, ephemeral local SQLite and HTTP only. No live provider or public listener.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomBytes } from 'node:crypto'
import { createSyntheticOidRuntime } from '../auth-worker/portable/runtime.mjs'
import { createOidLoopback, createPortableGateway } from '../src/portable/oend-gateway.mjs'

const atlasRoot=process.argv[2]
if(!atlasRoot||process.argv.length!==3)throw new Error('Usage: node scripts/rehearse-client-receipt-http.mjs /path/to/Atlas-checkout')
const load=path=>import(pathToFileURL(resolve(atlasRoot,path)).href)
const {openRehearsalDatabase}=await load('backend/portable/sqlite-d1.mjs')
const {bootstrapRehearsal}=await load('backend/portable/bootstrap.mjs')
const {createReadOnlyAtlasHost,oidVerificationBinding}=await load('backend/portable/http-host.mjs')
const {default:atlasWorker}=await load('backend/src/index.mjs')
const key=()=>randomBytes(32).toString('hex')
const directory=mkdtempSync(join(tmpdir(),'otya-receipt-http-'))
let runtime,oid,gateway,atlas,db
const password=key(), serviceToken=key()
const accounts=[
  {id:'synthetic-staff',email:'synthetic-staff@local.invalid',otyaId:'3id12345',password},
  {id:'synthetic-customer',email:'synthetic-customer@local.invalid',otyaId:'3id54321',password,receiptPhone:'+256000000001'},
  {id:'synthetic-other',email:'synthetic-other@local.invalid',otyaId:'3id67890',password,receiptPhone:'+256000000002'},
]
try{
  mkdirSync(join(directory,'oid'),{mode:0o700})
  runtime=await createSyntheticOidRuntime({directory:join(directory,'oid'),jwtKey:key(),encryptionKey:key(),accounts,receiptIdentityToken:serviceToken})
  oid=createOidLoopback(runtime,{receiptIdentity:true})
  const oidOrigin=await oid.listen()
  const login=async(account)=>{
    const response=await fetch(oidOrigin+'/auth/login',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({identifier:account.otyaId,password})})
    assert.equal(response.status,200,'synthetic account login')
    return (await response.json()).access_token
  }
  const [staff,customer,other]=await Promise.all(accounts.map(login))
  const file=join(directory,'atlas.sqlite')
  db=openRehearsalDatabase(file);bootstrapRehearsal(db.sqlite)
  chmodSync(file,0o600)
  const env={DB:db.DB,OID:oidVerificationBinding(oidOrigin,fetch,{receiptIdentity:true}),OTYAPOINT_BOOTSTRAP_OWNER_ID:accounts[0].id,
    PAYMENT_EXECUTION_ENABLED:'false',PROVIDER_EXECUTION_ENABLED:'false',PHONE_VERIFICATION_ENABLED:'false',ACCOUNT_EVENT_EMAIL_ENABLED:'false',
    CLIENT_AUTOMATIC_RECEIPTS_ENABLED:'true',CLIENT_RECEIPT_SERVICE_TOKEN:serviceToken,CLIENT_RECEIPT_HISTORY_ENABLED:'true'}
  const post=async(path,body,id,companyId,branchId)=>{
    const response=await atlasWorker.fetch(new Request('https://atlas.invalid'+path,{method:'POST',
      headers:{authorization:'Bearer '+staff,'content-type':'application/json','idempotency-key':id,...(companyId?{'x-company-id':companyId}:{}),...(branchId?{'x-branch-id':branchId}:{})},
      body:JSON.stringify(body)}),env)
    assert.equal(response.status,201,'synthetic '+path)
    return (await response.json()).data
  }
  const {company,branch}=await post('/v1/companies',{displayName:'Otya Synthetic Company',branchName:'Main',ownerName:'Synthetic Owner'},'receipt-http-company')
  db.sqlite.prepare("UPDATE companies SET status='ACTIVE' WHERE id=?").run(company.id)
  const op=(path,body,id)=>post(path,body,id,company.id,branch.id)
  const product=await op('/v1/products',{sku:'TEST-HTTP',name:'Synthetic item',costAmount:1000,sellingAmount:1500},'receipt-http-product')
  await op('/v1/stock/opening',{productId:product.id,quantity:5,reason:'Synthetic opening stock'},'receipt-http-stock')
  const drawer=await db.DB.prepare('SELECT id FROM cash_accounts WHERE company_id=?1').bind(company.id).first()
  const cash=await op('/v1/cash/sessions',{cashAccountId:drawer.id,openingAmount:0},'receipt-http-cash')
  const sale=await op('/v1/sales',{paymentMethod:'CASH',cashSessionId:cash.id,items:[{productId:product.id,quantity:2}],
    customerPhone:accounts[1].receiptPhone,customerReceiptRequested:true,tenderedAmount:3000},'receipt-http-sale')
  const owner=await db.DB.prepare('SELECT identity_subject,receipt_id FROM customer_receipt_owners').first()
  assert.equal(owner.identity_subject,accounts[1].id)
  db.close();db=null
  atlas=createReadOnlyAtlasHost({database:file,oidOrigin,receiptHistory:true})
  const atlasOrigin=await atlas.listen()
  // No private customer record database here: Atlas owns receipt history.
  gateway=createPortableGateway({oidOrigin,atlasOrigin,atlasReceiptHistory:true})
  const origin=await gateway.listen()
  const get=(path,token,source=origin)=>fetch(source+path,{headers:token?{authorization:'Bearer '+token}:{}})
  const status=await get('/v1/auth/client/onboarding/status',customer)
  assert.equal(status.status,200);assert.equal((await status.json()).ready,true)
  const owned=await get('/v1/customer/receipts',customer)
  assert.equal(owned.status,200)
  const history=await owned.json()
  assert.deepEqual(history.receipts.map(r=>[r.receiptNumber,r.totalAmount,r.receiptStatus]),[[sale.receiptNumber,3000,'ISSUED']])
  assert.equal(history.nextCursor,null)
  assert.deepEqual((await (await get('/v1/customer/receipts',other)).json()).receipts,[])
  assert.equal((await get('/v1/customer/receipts?after='+owner.receipt_id,other)).status,400)
  assert.equal((await get('/v1/customer/receipts')).status,401)
  assert.equal((await fetch(origin+'/internal/atlas/receipt-recipient',{method:'POST',headers:{authorization:'Bearer '+staff,'x-otya-service':'atlas-receipts','x-otya-service-token':serviceToken},body:'{}'})).status,404)
  assert.equal((await fetch(atlasOrigin+'/v1/sales',{method:'POST',headers:{authorization:'Bearer '+staff},body:'{}'})).status,405)
  console.log('PASS: real OID login and private identity lookup over loopback; actual Atlas cash sale and receipt ownership; OEnd customer API reads authoritative Atlas history over loopback; foreign account, cursor, and public service lookup denied.')
} finally {
  for(const resource of [gateway,atlas,oid,runtime,db])await resource?.close()
  rmSync(directory,{recursive:true,force:true})
}
