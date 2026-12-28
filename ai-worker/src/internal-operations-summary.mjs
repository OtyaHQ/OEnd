// Shared O service capability; separate from privileged owner sessions.
const PATH = "/internal/o/assist/operations-summary";
const SCOPES = new Set(["retail","agency-records","identity","communications","recovery"]);
const METRICS = new Set(["pendingOperations","failedOperations","reconciliationCases","lowStockItems","deliveryFailures"]);
const reply = (body,status=200) => Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
async function tokenMatches(binding,given) {
  let expected;
  try { expected=typeof binding==="string"?binding:await binding?.get?.(); } catch {return false;}
  if(typeof expected!=="string"||expected.length<32||expected.length>512||typeof given!=="string"||given.length<32||given.length>512)return false;
  const encoder=new TextEncoder();
  const [a,b]=await Promise.all([expected,given].map(async v=>new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(v)))));
  let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
async function boundedJson(request){
  if(!request.body||!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")||""))return null;
  const reader=request.body.getReader();const buffer=new Uint8Array(1024);let offset=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>buffer.length){await reader.cancel();return null;}buffer.set(value,offset);offset+=value.byteLength;}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0,offset)));}catch{return null;}
}
export function normalizeOperationsSummary(v){
  if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==3||!SCOPES.has(v.scope)||!["24h","7d"].includes(v.window)||!v.metrics||typeof v.metrics!=="object"||Array.isArray(v.metrics))return null;
  const entries=Object.entries(v.metrics);
  if(!entries.length||entries.length>METRICS.size||entries.some(([k,n])=>!METRICS.has(k)||!Number.isSafeInteger(n)||n<0||n>1000000))return null;
  return {scope:v.scope,window:v.window,metrics:Object.fromEntries(entries)};
}
export async function handleInternalOperationsSummary(request,env){
  const url=new URL(request.url);if(url.pathname!==PATH)return null;
  if(env.O_INTERNAL_ASSIST_ENABLED!=="true")return reply({error:"not_found"},404);
  if(request.method!=="POST"||url.search)return reply({error:"invalid_request"},400);
  if(!await tokenMatches(env.OTYA_O_INTERNAL_ASSIST_TOKEN,request.headers.get("x-otya-o-service-token")))return reply({error:"not_found"},404);
  const input=normalizeOperationsSummary(await boundedJson(request));
  if(!input)return reply({error:"invalid_summary_input"},400);
  if(!env.O_INTERNAL_ASSIST_RATE_LIMITER?.limit||!env.AI?.run||!env.AI_GATEWAY_ID||!env.OTYA_AI_MODEL)return reply({error:"service_unavailable"},503);
  try{
    if((await env.O_INTERNAL_ASSIST_RATE_LIMITER.limit({key:"oend-operations-summary"}))?.success!==true)return reply({error:"rate_limited"},429);
    const result=await env.AI.run(env.OTYA_AI_MODEL,{messages:[
      {role:"system",content:"Summarize only the supplied aggregate Otya operations counts. Describe uncertainty. Do not claim financial execution or authorize actions. No tools. Under 150 words."},
      {role:"user",content:JSON.stringify(input)}
    ],max_tokens:240},{gateway:{id:env.AI_GATEWAY_ID,skipCache:true,collectLog:false}});
    const summary=typeof result?.response==="string"?result.response.trim().slice(0,1200):"";
    if(!summary)return reply({error:"service_unavailable"},503);
    return reply({summary,advisoryOnly:true,scope:input.scope,window:input.window});
  }catch{return reply({error:"service_unavailable"},503);}
}
