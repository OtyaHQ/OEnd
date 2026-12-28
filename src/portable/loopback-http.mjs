// Synthetic private hosts only. No proxying, public listener, TLS termination,
// external service routing, or automatic retries.
import { createServer } from "node:http";
const MAX_BODY=32768, MAX_RESPONSE=1048576;
const allowedHeaders=["authorization","content-type","accept","origin","access-control-request-method","access-control-request-headers","x-company-id","x-branch-id","x-request-id","idempotency-key"];
const error=(status,message)=>Response.json({error:message},{status,headers:{"cache-control":"no-store"}});
async function boundedBody(stream,cap){
  if(!stream)return new Uint8Array();
  const chunks=[];let total=0;
  for await(const block of stream){total+=block.byteLength;if(total>cap)throw new Error("body_limit");chunks.push(Buffer.from(block));}
  return Buffer.concat(chunks);
}
export function loopbackHost(handler,{privateServiceHeaders=false}={}){
  const requestHeaders=privateServiceHeaders?[...allowedHeaders,"x-otya-service","x-otya-service-token"]:allowedHeaders;
  const server=createServer({maxHeaderSize:16384,requestTimeout:10000,headersTimeout:5000},async(req,res)=>{
    try{
      const host="127.0.0.1:"+server.address().port;
      if(req.socket.remoteAddress!=="127.0.0.1"||req.headersDistinct.host?.length!==1||req.headers.host!==host){res.writeHead(403,{"connection":"close"});res.end();return;}
      if(!req.url?.startsWith("/")||req.url.startsWith("//")||req.url.length>2048||/[\\#]/.test(req.url)){res.writeHead(400,{"connection":"close"});res.end();return;}
      const target=new URL(req.url,"http://"+host);
      if(target.pathname!==req.url.split("?")[0]||!["GET","POST","DELETE","OPTIONS"].includes(req.method)){res.writeHead(400,{"connection":"close"});res.end();return;}
      const headers=new Headers();
      for(const name of requestHeaders){
        const v=req.headersDistinct[name];if(v?.length>1)throw new Error("duplicate_header");if(v?.length===1)headers.set(name,v[0]);
      }
      if(req.headers["transfer-encoding"]||(req.headers["content-length"]&&(!/^\d+$/.test(req.headers["content-length"])||Number(req.headers["content-length"])>MAX_BODY))){res.writeHead(413,{"connection":"close"});res.end();return;}
      const body=await boundedBody(req,MAX_BODY);
      if(body.length&&["GET","OPTIONS"].includes(req.method)){res.writeHead(400);res.end();return;}
      const response=await handler(new Request(target,{method:req.method,headers,...(body.length?{body}: {})}));
      const payload=await boundedBody(response.body,MAX_RESPONSE);
      const out=new Headers({"content-type":"application/json; charset=utf-8","cache-control":"private, no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; frame-ancestors 'none'"});
      for(const key of ["access-control-allow-origin","access-control-allow-methods","access-control-allow-headers","access-control-expose-headers","access-control-max-age","vary","x-otya-api-version","x-otya-customer-mode"]){const v=response.headers.get(key);if(v)out.set(key,v);}
      res.writeHead(response.status,Object.fromEntries(out));res.end(payload);
    }catch{if(!res.headersSent)res.writeHead(503,{"cache-control":"no-store","content-type":"application/json"});res.end('{"error":"service_unavailable"}');}
  });
  server.maxConnections=32;
  server.maxRequestsPerSocket=100;
  return Object.freeze({
    async listen(port=0){await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,"127.0.0.1",()=>{server.off("error",reject);resolve();});});return "http://127.0.0.1:"+server.address().port;},
    async close(){if(!server.listening)return;await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
  });
}

// Compatible shape for the existing OEnd fetch bindings, deliberately limited
// to explicit loopback destinations and fixed service authority.
export function privateRehearsalBinding({origin,authority,permit}){
  const url=new URL(origin);
  if(url.protocol!=="http:"||url.hostname!=="127.0.0.1"||!url.port||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw new Error("Explicit IPv4 loopback origin required");
  return Object.freeze({
    async fetch(request){
      const incoming=new URL(request.url);
      if(incoming.origin!==authority||!permit(request.method,incoming.pathname))return error(404,"route_not_available");
      const target=new URL(incoming.pathname+incoming.search,url);
      if(target.origin!==url.origin)return error(400,"invalid_target");
      const headers=new Headers();
      for(const name of allowedHeaders){if(request.headers.has(name))headers.set(name,request.headers.get(name));}
      const body=await boundedBody(request.body,MAX_BODY);
      const response=await fetch(target,{method:request.method,headers,redirect:"error",signal:AbortSignal.any([request.signal,AbortSignal.timeout(10000)]),...(body.length?{body}:{})});
      const payload=await boundedBody(response.body,MAX_RESPONSE);
      if(response.status===204||response.status===304)return new Response(null,{status:response.status,headers:response.headers});
      return new Response(payload,{status:response.status,headers:response.headers});
    }
  });
}
