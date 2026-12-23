// Same-origin browser BFF for the existing Space account UI. Never accepts
// browser-supplied bearer credentials or identity. The trusted service must
// independently verify the current OID token and derive record ownership.
import {isAllowedSameOriginBrowserRequest} from "./browser-origin-policy.mjs";
const identifier=/^[a-zA-Z0-9_-]{1,96}$/;
const reply=(status,data)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; frame-ancestors 'none'"}});
const base="https://customer-records.internal";
function route(parts,method){
  if(!Array.isArray(parts)||!parts.length||parts.length>2)return null;
  if(parts.length===1&&method==="GET"&&["capabilities","notices","objects"].includes(parts[0]))return parts[0];
  if(parts.length!==2||typeof parts[1]!=="string"||!identifier.test(parts[1]))return null;
  if(parts[0]==="objects"&&["GET","POST","DELETE"].includes(method))return "objects/"+parts[1];
  if(parts[0]==="notices"&&method==="POST")return "notices/"+parts[1];
  return null;
}
async function bounded(stream,max){
  if(!stream)return new Uint8Array();
  const reader=stream.getReader(),chunks=[];let count=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      count+=value.byteLength;
      if(count>max){await reader.cancel();throw new Error("body limit");}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const out=new Uint8Array(count);let offset=0;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.byteLength;}
  return out;
}
export async function proxyCustomerRecordsBrowser({request,parts,accessToken,binding}){
  const url=new URL(request.url),method=request.method;
  if(!isAllowedSameOriginBrowserRequest({method,origin:request.headers.get("origin"),requestOrigin:url.origin,secFetchSite:request.headers.get("sec-fetch-site")}))return reply(403,{error:"origin_not_allowed"});
  const suffix=route(parts,method);
  if(!suffix)return reply(404,{error:"not_found"});
  if(!binding)return reply(404,{error:"customer_records_not_enabled"});
  if(typeof accessToken!=="string"||!accessToken||accessToken.length>8192||/[\r\n\0]/.test(accessToken))return reply(401,{error:"unauthorized"});
  if(request.headers.has("authorization"))return reply(400,{error:"unexpected_authorization"});
  let search="";
  if(url.search){
    if(!["notices","objects"].includes(suffix)||url.searchParams.size!==1||url.searchParams.getAll("after").length!==1||!identifier.test(url.searchParams.get("after")??""))return reply(400,{error:"invalid_query"});
    search="?after="+encodeURIComponent(url.searchParams.get("after"));
  }
  const headers=new Headers({accept:"application/json",authorization:"Bearer "+accessToken});
  let body;
  if(method==="POST"&&suffix.startsWith("objects/")){
    if(request.headers.get("content-type")!=="application/json")return reply(400,{error:"invalid_object"});
    try{body=await bounded(request.body,32768);}catch{return reply(413,{error:"body_limit"});}
    headers.set("content-type","application/json");
  }else if(request.body)return reply(400,{error:"unexpected_body"});
  try{
    const target=new URL("/v1/customer/"+suffix+search,base);
    const upstream=await binding.fetch(new Request(target,{method,headers,...(body?{body}:{}),redirect:"error",signal:AbortSignal.timeout(10000)}));
    if(![200,400,401,403,404,409,413,429,503].includes(upstream.status))return reply(503,{error:"customer_records_unavailable"});
    const raw=await bounded(upstream.body,262144);
    const value=JSON.parse(new TextDecoder().decode(raw));
    if(!value||typeof value!=="object"||Array.isArray(value))return reply(503,{error:"customer_records_unavailable"});
    // This BFF supports a synthetic rehearsal, not live customer storage.
    // Do not expose arbitrary upstream fields, cookies, tokens or debug details.
    if(upstream.status!==200)return reply(upstream.status,{error:"customer_records_request_failed"});
    if(upstream.headers.get("x-otya-customer-mode")!=="synthetic-rehearsal")return reply(503,{error:"customer_records_unavailable"});
    if(suffix==="capabilities"){
      if(value.mode!=="synthetic-rehearsal"||value.objects!==true||value.notices!==true||value.maxObjectBytes!==16384)return reply(503,{error:"customer_records_unavailable"});
      return reply(200,{mode:value.mode,objects:true,notices:true,maxObjectBytes:16384});
    }
    if(suffix==="objects"){
      if(!Array.isArray(value.objects)||value.objects.length>25||!value.objects.every(x=>x&&typeof x.id==="string"&&identifier.test(x.id)&&Number.isSafeInteger(x.bytes)&&x.bytes>=0&&x.bytes<=1048576))return reply(503,{error:"customer_records_unavailable"});
      if(value.nextCursor!==null&&(value.objects.length!==25||value.nextCursor!==value.objects.at(-1).id))return reply(503,{error:"customer_records_unavailable"});
      return reply(200,{objects:value.objects.map(({id,bytes})=>({id,bytes})),nextCursor:value.nextCursor});
    }
    if(suffix==="notices"){
      if(!Array.isArray(value.notices)||value.notices.length>25||!value.notices.every(x=>x&&typeof x.id==="string"&&identifier.test(x.id)&&typeof x.text==="string"&&x.text.length<=4096&&typeof x.read==="boolean"))return reply(503,{error:"customer_records_unavailable"});
      return reply(200,{notices:value.notices.map(({id,text,read})=>({id,text,read}))});
    }
    const id=parts[1];
    if(value.id!==id)return reply(503,{error:"customer_records_unavailable"});
    if(suffix.startsWith("objects/")&&method==="GET"){
      if(typeof value.data!=="string"||value.data.length>21848||!/^[A-Za-z0-9+/]*={0,2}$/.test(value.data))return reply(503,{error:"customer_records_unavailable"});
      return reply(200,{id,data:value.data});
    }
    if(suffix.startsWith("objects/")&&method==="DELETE"){
      if(value.deleted!==true)return reply(503,{error:"customer_records_unavailable"});
      return reply(200,{id,deleted:true});
    }
    if(suffix.startsWith("notices/")&&value.read!==true)return reply(503,{error:"customer_records_unavailable"});
    return reply(200,suffix.startsWith("notices/")?{id,read:true}:{id});
  }catch{return reply(503,{error:"customer_records_unavailable"});}
}

// Explicit local-development adapter. No dynamic service discovery, DNS
// lookup, redirects, browser-selected destination or production HTTP origin.
export function createLoopbackCustomerRecordsBinding(origin){
  const local=new URL(origin);
  if(local.protocol!=="http:"||local.hostname!=="127.0.0.1"||!local.port||local.pathname!=="/"||local.username||local.password||local.search||local.hash)throw new Error("Explicit loopback records origin required");
  return Object.freeze({
    async fetch(request){
      const incoming=new URL(request.url);
      if(incoming.origin!==base||!incoming.pathname.startsWith("/v1/customer/"))throw new Error("Invalid service request");
      const target=new URL(incoming.pathname+incoming.search,local);
      if(target.origin!==local.origin)throw new Error("Invalid local target");
      const body=await bounded(request.body,32768);
      return fetch(target,{method:request.method,headers:request.headers,...(body.byteLength?{body}:{}),redirect:"error",signal:AbortSignal.any([request.signal,AbortSignal.timeout(10000)])});
    }
  });
}
