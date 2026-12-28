import { normalizeOperationsSummary } from "../../ai-worker/src/internal-operations-summary.mjs";

// Server-only client. Callers must obtain authorized aggregate counts from the
// owning service; this helper is never a public request handler.
export async function requestOInternalSummary(env, aggregate) {
  const input=normalizeOperationsSummary(aggregate);
  if(!input)return {available:false,error:"invalid_summary_input"};
  let token;
  try{const v=env?.OTYA_O_INTERNAL_ASSIST_TOKEN;token=typeof v==="string"?v:await v?.get?.();}catch{return {available:false,error:"service_unavailable"};}
  if(typeof token!=="string"||token.length<32||token.length>512||!env?.AI_SUPPORT?.fetch)return {available:false,error:"service_unavailable"};
  try{
    const response=await env.AI_SUPPORT.fetch(new Request("https://o/internal/o/assist/operations-summary",{
      method:"POST",headers:{"content-type":"application/json","x-otya-o-service-token":token},
      body:JSON.stringify(input),redirect:"manual",signal:AbortSignal.timeout(15000),
    }));
    if(!response.ok||!response.body)return {available:false,error:response.status===429?"rate_limited":"service_unavailable"};
    const reader=response.body.getReader();const buffer=new Uint8Array(8192);let offset=0;
    while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>buffer.length){await reader.cancel();return {available:false,error:"service_unavailable"};}buffer.set(value,offset);offset+=value.byteLength;}
    const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0,offset)));
    if(data?.advisoryOnly!==true||data.scope!==input.scope||data.window!==input.window||typeof data.summary!=="string"||!data.summary.trim()||data.summary.length>1200)return {available:false,error:"service_unavailable"};
    return {available:true,advisoryOnly:true,scope:data.scope,window:data.window,summary:data.summary};
  }catch{return {available:false,error:"service_unavailable"};}
}
