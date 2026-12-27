// Invoke against the exact companion Atlas checkout; only synthetic identities and in-memory SQLite.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { handleClientReceiptIdentity } from '../auth-worker/src/client-receipt-identity.ts'
import { readBoundedJsonObject } from '../auth-worker/src/bounded-json.ts'
import { dispatchVersionedApiRequest } from '../src/lib/api-gateway.mjs'

const atlasRoot=process.argv[2]
if (!atlasRoot || process.argv.length!==3) throw new Error('Usage: node scripts/rehearse-client-receipt-integration.mjs /path/to/exact/Atlas-checkout')
const load=path=>import(pathToFileURL(resolve(atlasRoot,path)).href)
const {resolveReceiptRecipient,prepareReceiptRouting}=await load('backend/src/customer-receipt-automatic.mjs')
const {handleCustomerReceiptHistory}=await load('backend/src/customer-receipt-history.mjs')
const {openRehearsalDatabase}=await load('backend/portable/sqlite-d1.mjs')
const token='synthetic-only-'+'x'.repeat(48)
const owner={id:'synthetic-customer',email:'synthetic-customer@local.invalid',is_verified:1,phone_number:'+256700000001',phone_verified_at:'2026-12-27T00:00:00Z',phone_verification_method:'egosms'}
const staff={...owner,id:'synthetic-staff',email:'synthetic-staff@local.invalid',phone_number:null,phone_verified_at:null,phone_verification_method:null}
const other={...owner,id:'synthetic-other',email:'synthetic-other@local.invalid',phone_number:'+256700000002'}
const users=[staff,owner,other]
const identityFor=request=>users.find(user=>request.headers.get('authorization')==='Bearer '+user.id)??null
const OID={fetch:request=>handleClientReceiptIdentity(request,{OTYA_CLIENT_RECEIPT_IDENTITY_ENABLED:'true',CLIENT_RECEIPT_SERVICE_TOKEN:token},{
  authenticate:async request=>identityFor(request),
  authenticateService:async(provided,expected)=>provided===expected,
  reserve:async()=>true,
  read:readBoundedJsonObject,
  findPhoneOwners:async phone=>users.filter(user=>user.phone_number===phone),
})}
const db=openRehearsalDatabase()
try {
  db.sqlite.exec(`CREATE TABLE companies(id TEXT PRIMARY KEY,status TEXT);
    INSERT INTO companies VALUES ('synthetic-company','ACTIVE');
    CREATE TABLE issued_receipts(id TEXT PRIMARY KEY,company_id TEXT,receipt_number TEXT,receipt_kind TEXT,source_type TEXT,total_amount INTEGER,currency TEXT,issued_at TEXT,issue_status TEXT);
    CREATE TABLE customer_receipt_owners(company_id TEXT,receipt_id TEXT,identity_subject TEXT);
    CREATE TRIGGER customer_receipt_owner_insert_guard BEFORE INSERT ON customer_receipt_owners BEGIN SELECT 1; END;
    CREATE TRIGGER customer_receipt_owners_immutable BEFORE UPDATE ON customer_receipt_owners BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TRIGGER customer_receipt_owners_retained BEFORE DELETE ON customer_receipt_owners BEGIN SELECT RAISE(ABORT,'retained'); END;`)
  const atlas={DB:db.DB,OID,CLIENT_AUTOMATIC_RECEIPTS_ENABLED:'true',CLIENT_RECEIPT_HISTORY_ENABLED:'true',CLIENT_RECEIPT_SERVICE_TOKEN:token}
  const routing=await prepareReceiptRouting(atlas,owner.phone_number)
  const request=new Request('https://atlas.invalid/v1/sales',{headers:{authorization:'Bearer '+staff.id}})
  const subject=await resolveReceiptRecipient(request,atlas,{userId:staff.id,emailVerified:true},{scopedBranchId:'synthetic-branch'},owner.phone_number,routing)
  assert.equal(subject,owner.id)
  // The full Atlas SQLite test separately verifies atomic sale/receipt/owner insertion.
  db.sqlite.prepare("INSERT INTO issued_receipts VALUES ('receipt-1','synthetic-company','SYNTHETIC-REF','RETAIL_SALE','SALE',1000,'UGX','2026-12-27T00:00:00Z','ISSUED')").run()
  db.sqlite.prepare("INSERT INTO customer_receipt_owners VALUES ('synthetic-company','receipt-1',?)").run(subject)
  const gateway={OPOINT_API:{fetch:request=>{
    const user=identityFor(request)
    return handleCustomerReceiptHistory(request,atlas,{userId:user?.id,emailVerified:user?.is_verified===1})
  }}}
  const get=(user,query='')=>dispatchVersionedApiRequest(new Request('https://otya.site/v1/customer/receipts'+query,{headers:{authorization:'Bearer '+user.id}}),gateway)
  const result=await get(owner)
  assert.equal(result.status,200)
  assert.deepEqual(await result.json(),{receipts:[{receiptNumber:'SYNTHETIC-REF',kind:'RETAIL_SALE',totalAmount:1000,currency:'UGX',issuedAt:'2026-12-27T00:00:00Z',receiptStatus:'ISSUED'}],nextCursor:null})
  assert.deepEqual(await (await get(other)).json(),{receipts:[],nextCursor:null})
  assert.equal((await get(other,'?after=receipt-1')).status,400)
  owner.phone_verified_at=null
  assert.equal((await get(owner)).status,403)
  console.log('PASS: OEnd gateway → Atlas history → OID fresh proof; Atlas recipient resolution → OID; cross-account and revoked proof denied.')
} finally {db.close()}
