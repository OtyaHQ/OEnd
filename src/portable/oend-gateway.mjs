// Uses the current OEnd versioned router, not a second route implementation.
// Only the tested synthetic identity and Atlas read contracts are exposed.
import { createCustomerRecordsHandler } from "./customer-records-api.mjs";
import { dispatchVersionedApiRequest, resolveVersionedApiRoute } from "../lib/api-gateway.mjs";
import { loopbackHost,privateRehearsalBinding } from "./loopback-http.mjs";
const auth=new Set(["POST /auth/register","POST /auth/login/otp/request","POST /auth/login/otp/verify","POST /auth/forgot-password","POST /auth/reset-password","POST /auth/send-verification","POST /auth/verify-email","POST /auth/login","POST /auth/refresh","POST /auth/logout","GET /auth/verify","GET /auth/me","GET /auth/2fa/status","POST /auth/2fa/setup","POST /auth/2fa/enable","POST /auth/2fa/disable","POST /auth/2fa/recovery-codes","GET /auth/sessions","DELETE /auth/sessions","POST /auth/sessions/revoke-all"]);
const atlas=new Set(["GET /v1/capabilities","GET /v1/me","GET /v1/branches","GET /v1/products","GET /v1/overview","GET /v1/ledger/entries"]);
const permitted=(set,method,path)=>set.has(method+" "+path);
export function createOidLoopback(runtime,{receiptIdentity=false}={}){
  return loopbackHost(request=>{
    const url=new URL(request.url);
    const receiptRoute=receiptIdentity&&((request.method==="GET"&&url.pathname==="/auth/client/onboarding/status")||(request.method==="POST"&&url.pathname==="/internal/atlas/receipt-recipient"));
    if(url.search||(!permitted(auth,request.method,url.pathname)&&!receiptRoute))return Response.json({error:"route_not_available"},{status:404});
    return runtime.fetch(new Request("https://oid.internal"+url.pathname,request));
  },{privateServiceHeaders:receiptIdentity});
}
export function createPortableGateway({oidOrigin,atlasOrigin,records,atlasReceiptHistory=false}){
  const authAllowed=(m,p)=>permitted(auth,m,p)||(atlasReceiptHistory&&m==="GET"&&p==="/auth/client/onboarding/status");
  const atlasAllowed=(m,p)=>permitted(atlas,m,p)||(atlasReceiptHistory&&m==="GET"&&p==="/v1/client/receipts");
  const AUTH=privateRehearsalBinding({origin:oidOrigin,authority:"https://oid.internal",permit:authAllowed});
  const OPOINT_API=privateRehearsalBinding({origin:atlasOrigin,authority:"https://opoint.internal",permit:atlasAllowed});
  const customerRecords=records?createCustomerRecordsHandler({records,verify:authorization=>AUTH.fetch(new Request("https://oid.internal/auth/verify",{headers:{authorization}}))}):null;
  return loopbackHost(request=>{
    const path=new URL(request.url).pathname;
    if(customerRecords&&path.startsWith("/v1/customer/")&&!(atlasReceiptHistory&&path==="/v1/customer/receipts"))return customerRecords(request);
    if(request.method==="OPTIONS"){
      const m=request.headers.get("access-control-request-method")||"";
      if(!isAllowed(m,path,authAllowed,atlasAllowed))return Response.json({error:"route_not_available"},{status:404});
    }else if(!isAllowed(request.method,path,authAllowed,atlasAllowed))return Response.json({error:"route_not_available"},{status:404});
    return dispatchVersionedApiRequest(request,{AUTH,OPOINT_API});
  });
}
function isAllowed(method,path,authAllowed,atlasAllowed){
  const route=resolveVersionedApiRoute(path);
  if(!route)return false;
  const upstream=route.upstreamPrefix+path.slice(route.prefix.length);
  if(route.binding==="AUTH")return authAllowed(method,upstream);
  if(route.binding==="OPOINT_API")return atlasAllowed(method,upstream);
  return false;
}
