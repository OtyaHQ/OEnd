// Explicit operator-only synthetic projection. Atlas remains the source of
// truth; never infer receipt ownership from an email/phone or expose cost data.
// Both OID sessions must be verified and an owner/admin must confirm the handoff.
import {privateRehearsalBinding} from "./loopback-http.mjs";
const idPattern=/^[a-zA-Z0-9_-]{1,96}$/;
export async function shareSyntheticRetailReceipt({records,oidOrigin,atlasOrigin,staffToken,customerToken,companyId,saleId,confirmed}){
  if(confirmed!==true||!idPattern.test(companyId||"")||!idPattern.test(saleId||"")||
    typeof staffToken!=="string"||typeof customerToken!=="string"||staffToken===customerToken)throw new Error("Explicit receipt handoff required");
  const oid=privateRehearsalBinding({origin:oidOrigin,authority:"https://oid.internal",permit:(m,p)=>m==="GET"&&p==="/auth/verify"});
  const atlas=privateRehearsalBinding({origin:atlasOrigin,authority:"https://atlas.internal",permit:(m,p)=>m==="GET"&&["/v1/me","/v1/sales"].includes(p)});
  const query=async(binding,url,token)=>{
    const result=await binding.fetch(new Request(url,{headers:{authorization:"Bearer "+token,accept:"application/json"}}));
    if(!result.ok)throw new Error("Receipt source or identity unavailable");
    return result.json();
  };
  const [staff,customer]=await Promise.all([staffToken,customerToken].map(token=>query(oid,"https://oid.internal/auth/verify",token)));
  for(const identity of [staff,customer])if(identity.ok!==true||identity.email_verified!==true||!/^synthetic-[a-z0-9-]+$/.test(identity.user_id||""))throw new Error("Verified synthetic identities required");
  if(staff.user_id===customer.user_id)throw new Error("Separate customer required");
  const membership=await query(atlas,"https://atlas.internal/v1/me",staffToken);
  if(membership.data?.userId!==staff.user_id||!membership.data.memberships?.some(m=>m.company_id===companyId&&m.status==="ACTIVE"&&["OWNER","ADMIN"].includes(m.role_key)))throw new Error("Management approval required");
  const list=await query(atlas,"https://atlas.internal/v1/sales?companyId="+encodeURIComponent(companyId),staffToken);
  const sale=list.data?.find(row=>row.id===saleId);
  if(!sale||sale.status!=="COMPLETED"||typeof sale.completed_at!=="string")throw new Error("Completed sale not available");
  // Snapshot, not a statement of current refund or settlement status.
  const receipt={id:sale.id,receiptNumber:sale.receipt_number,currency:"UGX",totalAmount:sale.total_amount,statusAtCapture:sale.status,completedAt:sale.completed_at,capturedAt:new Date().toISOString()};
  // Exact replay returns existing snapshot; different customer cannot claim it.
  const existing=records.getReceipt(customer.user_id,sale.id);
  if(existing)return existing;
  records.publishReceipt(customer.user_id,receipt);return receipt;
}
