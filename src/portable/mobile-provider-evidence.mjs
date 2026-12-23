// Offline merchant-contract acceptance rehearsal. A webhook is only a hint.
// This module does not call an adapter, mutate the ledger, or authorize money.
const providerNames=new Set(["mtn","airtel"]);
const operationKinds=new Set(["collection","disbursement"]);
const statuses=new Set(["pending","succeeded","failed"]);
const ref=/^[A-Za-z0-9_-]{8,96}$/;
const msisdn=/^\+256[0-9]{9}$/;
const id=/^[A-Za-z0-9._:-]{1,128}$/;
function valid(intent){
  return intent&&providerNames.has(intent.provider)&&operationKinds.has(intent.kind)&&
    typeof intent.referenceId==="string"&&ref.test(intent.referenceId)&&
    Number.isSafeInteger(intent.amountUgx)&&intent.amountUgx>0&&intent.currency==="UGX"&&
    typeof intent.msisdn==="string"&&msisdn.test(intent.msisdn)&&
    typeof intent.merchantAccount==="string"&&id.test(intent.merchantAccount)&&
    typeof intent.providerReference==="string"&&id.test(intent.providerReference);
}
const unknown=reason=>Object.freeze({kind:"unknown",reason,mayRetry:false,mayPost:false});
export function assessSyntheticProviderStatus(intent,evidence){
  if(!valid(intent))return unknown("invalid_intent");
  if(!evidence||evidence.source!=="synthetic_authenticated_status_query"||!valid(evidence)||!statuses.has(evidence.status))return unknown("unverified_evidence");
  for(const field of ["provider","kind","referenceId","amountUgx","currency","msisdn","merchantAccount","providerReference"]){
    if(intent[field]!==evidence[field])return unknown("evidence_mismatch");
  }
  // Even a complete match is a synthetic candidate, never a booking decision.
  return Object.freeze({kind:"synthetic_match",status:evidence.status,mayRetry:false,mayPost:false});
}
