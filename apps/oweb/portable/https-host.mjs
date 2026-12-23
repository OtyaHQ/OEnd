// Synthetic private Atlas Web: exact UI and BFF, no Worker runtime.
import {createServer} from "node:https";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {privateRehearsalBinding} from "../../../src/portable/loopback-http.mjs";
import {readOperatorPrivateFile} from "../../../src/portable/operator-private-file.mjs";
import worker from "../src/worker.mjs";
const assets=new Map([
  ["/",["index.html","text/html; charset=utf-8"]],
  ["/oweb.config.js",["oweb.config.js","text/javascript; charset=utf-8"]],
  ["/src/config.js",["src/config.js","text/javascript; charset=utf-8"]],
  ["/src/main.js",["src/main.js","text/javascript; charset=utf-8"]],
  ["/src/styles.css",["src/styles.css","text/css; charset=utf-8"]],
]);
const oidRoutes=new Set(["GET /auth/verify","POST /auth/login/otp/request","POST /auth/login/otp/verify","POST /auth/refresh","POST /auth/logout"]);
const atlasRoutes=new Set(["GET /v1/me","GET /v1/branches","GET /v1/products","GET /v1/staff","GET /v1/me/work-assignments","GET /v1/overview"]);
const security={
  "cache-control":"private, no-store, max-age=0",
  "content-security-policy":"default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'",
  "x-content-type-options":"nosniff","x-frame-options":"DENY","referrer-policy":"strict-origin-when-cross-origin",
  "permissions-policy":"camera=(), microphone=(), geolocation=(), payment=()",
  "cross-origin-opener-policy":"same-origin","cross-origin-resource-policy":"same-origin",
};
async function bounded(stream,max){
  const chunks=[];let n=0;
  if(stream)for await(const chunk of stream){n+=chunk.byteLength;if(n>max)throw new Error("limit");chunks.push(Buffer.from(chunk));}
  return Buffer.concat(chunks);
}
// Shared private TLS adapter. Callers supply an explicit handler and header allowlist.
export function createPrivateHttpsHost({key,cert,handler,headersAllowed,maxBody=2048,allowDelete=false}){
  const server=createServer({key,cert,minVersion:"TLSv1.2",maxHeaderSize:16384,requestTimeout:10000,headersTimeout:5000},async(req,res)=>{
    try{
      const host="127.0.0.1:"+server.address().port;
      if(req.socket.remoteAddress!=="127.0.0.1"||req.headersDistinct.host?.length!==1||req.headers.host!==host){res.writeHead(403,security);res.end();return;}
      if(!req.url?.startsWith("/")||req.url.startsWith("//")||req.url.length>2048||/[\\#]/.test(req.url)||!(["GET","POST"].includes(req.method)||(allowDelete&&req.method==="DELETE"))){res.writeHead(400,security);res.end();return;}
      const target=new URL(req.url,"https://"+host);
      if(target.pathname!==req.url.split("?")[0]||req.headers["transfer-encoding"]||Number(req.headers["content-length"]||0)>maxBody){res.writeHead(400,security);res.end();return;}
      const headers=new Headers();
      for(const name of headersAllowed){const values=req.headersDistinct[name];if(values?.length>1)throw new Error("duplicate header");if(values?.length===1)headers.set(name,values[0]);}
      const body=await bounded(req,maxBody);
      if(["GET","DELETE"].includes(req.method)&&body.length){res.writeHead(400,security);res.end();return;}
      const response=await handler(new Request(target,{method:req.method,headers,...(body.length?{body}:{})}));
      const payload=await bounded(response.body,2*1024*1024);
      const out={...security,"content-type":response.headers.get("content-type")||"application/json"};
      const cookies=response.headers.getSetCookie();
      if(cookies.length)out["set-cookie"]=cookies;
      res.writeHead(response.status,out);res.end(payload);
    }catch{
      if(!res.headersSent)res.writeHead(503,{...security,"content-type":"application/json"});
      res.end('{"error":"service_unavailable"}');
    }
  });
  server.maxConnections=32;server.maxRequestsPerSocket=100;
  let closing;
  return Object.freeze({
    async listen(port=0){
      if(!Number.isInteger(port)||port<0||port>65535)throw new Error("Invalid port");
      await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,"127.0.0.1",()=>{server.off("error",reject);resolve();});});
      return "https://127.0.0.1:"+server.address().port;
    },
    close(){return closing??=(async()=>{if(server.listening)await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));})();},
  });
}
export function createPortableAtlasWeb({oidOrigin,atlasOrigin,key,cert,branchManagement=false,catalogManagement=false}){
  const bind=(origin,authority,routes)=>privateRehearsalBinding({origin,authority,permit:(m,p)=>routes.has(m+" "+p)});
  const staticFiles=new Map([...assets].map(([path,[file,type]])=>[path,{body:readFileSync(new URL("../"+file,import.meta.url)),type}]));
  const env=Object.freeze({
    OID:bind(oidOrigin,"https://auth",oidRoutes),OPOINT_API:bind(atlasOrigin,"https://opoint",new Set([...atlasRoutes,...(branchManagement?["POST /v1/branches"]:[]),...(catalogManagement?["POST /v1/products"]:[])])),
    ATLAS_BRANCH_MANAGEMENT_ENABLED:branchManagement?"true":"false",
    ATLAS_CATALOG_MANAGEMENT_ENABLED:catalogManagement?"true":"false",
    ASSETS:Object.freeze({fetch(request){const url=new URL(request.url),file=staticFiles.get(url.pathname);
      if(request.method!=="GET"||url.search||!file)return Response.json({error:"not_found"},{status:404});
      return new Response(file.body,{headers:{"content-type":file.type}});
    }}),
  });
  return createPrivateHttpsHost({key,cert,headersAllowed:["cookie","origin","content-type","accept","idempotency-key"],handler:request=>worker.fetch(request,env)});
}
// Separate customer-only HTTPS entry point. Never expose Atlas or owner routes.
const customerRoutes=new Set(["POST /v1/auth/login/otp/request","POST /v1/auth/login/otp/verify","GET /v1/auth/me","POST /v1/auth/refresh","POST /v1/auth/logout","GET /v1/customer/notices","GET /v1/customer/receipts","GET /v1/customer/objects"]);
export function createPortableCustomerHttps({gatewayOrigin,key,cert}){
  const binding=privateRehearsalBinding({origin:gatewayOrigin,authority:"https://customer.internal",permit:(m,p)=>customerRoutes.has(m+" "+p)||(["GET","POST","DELETE"].includes(m)&&/^\/v1\/customer\/objects\/[A-Za-z0-9_-]{1,96}$/.test(p))||(m==="POST"&&/^\/v1\/customer\/notices\/[A-Za-z0-9_-]{1,96}$/.test(p))});
  return createPrivateHttpsHost({key,cert,headersAllowed:["authorization","content-type","accept","origin"],maxBody:32768,allowDelete:true,handler:request=>{
    if(request.headers.has("origin"))return Response.json({error:"origin_not_allowed"},{status:403});
    const url=new URL(request.url);
    return binding.fetch(new Request("https://customer.internal"+url.pathname+url.search,request));
  }});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  let host;
  try{
    if(process.argv.length!==4||process.argv[2]!=="--synthetic-rehearsal")throw new Error("Explicit rehearsal config required");
    const config=JSON.parse(readOperatorPrivateFile(process.argv[3],8192));
    const tls={key:readOperatorPrivateFile(config.keyFile,32768),cert:readOperatorPrivateFile(config.certFile,32768)};
    if(config.mode==="customer")host=createPortableCustomerHttps({gatewayOrigin:config.gatewayOrigin,...tls});
    else if(config.mode==="atlas")host=createPortableAtlasWeb({oidOrigin:config.oidOrigin,atlasOrigin:config.atlasOrigin,branchManagement:config.branchManagement===true,catalogManagement:config.catalogManagement===true,...tls});
    else throw new Error("Explicit surface required");
    console.log("Otya private HTTPS rehearsal: "+await host.listen(config.port??8443));
    for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>host.close().catch(()=>{process.exitCode=1;}));
  }catch{await host?.close();console.error("Unable to start private HTTPS rehearsal; review config and TLS files.");process.exitCode=1;}
}
