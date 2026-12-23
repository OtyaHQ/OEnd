// Private customer records API for the portable rehearsal. Scope is derived
// exclusively from the current OID verifier, never request-supplied identity.
// No public listener, cross-origin browser access, or customer notice publishing.
const idPattern=/^[a-zA-Z0-9_-]{1,96}$/;
const routePattern=/^\/v1\/customer\/(objects|notices|receipts)(?:\/([a-zA-Z0-9_-]{1,96}))?$/;
const reply=(status,data)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-otya-api-version":"1","x-otya-customer-mode":"synthetic-rehearsal","x-content-type-options":"nosniff"}});
export function createCustomerRecordsHandler({records,verify}){
  return async request=>{
    const url=new URL(request.url),match=routePattern.exec(url.pathname);
    const capabilities=url.pathname==="/v1/customer/capabilities"&&request.method==="GET"&&!url.search;
    if(!match&&!capabilities)return reply(404,{error:"not_found"});
    if(request.headers.has("origin"))return reply(403,{error:"origin_not_allowed"});
    const [,kind,id]=match??[];
    const method=request.method;
    if(!capabilities&&!((kind==="objects"&&((!id&&method==="GET")||(id&&["GET","POST","DELETE"].includes(method))))||(kind==="receipts"&&!id&&method==="GET")||(kind==="notices"&&((!id&&method==="GET")||(id&&method==="POST")))))return reply(404,{error:"not_found"});
    const token=request.headers.get("authorization");
    if(!token?.startsWith("Bearer "))return reply(401,{error:"unauthorized"});
    let identity;
    try{identity=await verify(token);}catch{return reply(503,{error:"identity_unavailable"});}
    if(identity.status===401||identity.status===403)return reply(401,{error:"unauthorized"});
    if(!identity.ok)return reply(503,{error:"identity_unavailable"});
    let user;
    try{user=await identity.json();}catch{return reply(503,{error:"identity_unavailable"});}
    if(user.ok!==true||typeof user.user_id!=="string"||!idPattern.test(user.user_id))return reply(503,{error:"identity_unavailable"});
    if(user.email_verified!==true)return reply(403,{error:"verified_identity_required"});
    if(capabilities)return reply(200,{mode:"synthetic-rehearsal",objects:true,notices:true,receipts:true,maxObjectBytes:16384});
    const owner=user.user_id;
    if(kind==="objects"&&!id){
      if([...url.searchParams.keys()].some(k=>k!=="after")||url.searchParams.getAll("after").length>1)return reply(400,{error:"invalid_query"});
      const after=url.searchParams.get("after")??"";
      if(after&&!idPattern.test(after))return reply(400,{error:"invalid_query"});
      const objects=records.listObjects(owner,{after,limit:26});
      return reply(200,{objects:objects.slice(0,25),nextCursor:objects.length>25?objects[24].id:null});
    }
    if(kind==="objects"&&method==="DELETE"){
      if(url.search||request.body)return reply(400,{error:"invalid_object"});
      return records.deleteObject(owner,id)?reply(200,{id,deleted:true}):reply(404,{error:"not_found"});
    }
    if(kind==="objects"&&method==="GET"){
      if(url.search)return reply(400,{error:"invalid_query"});
      const data=records.getObject(owner,id);
      if(data===null)return reply(404,{error:"not_found"});
      if(data.length>16384)return reply(413,{error:"object_too_large"});
      return reply(200,{id,data:data.toString("base64")});
    }
    if(kind==="objects"&&method==="POST"){
      if(url.search||request.headers.get("content-type")!=="application/json")return reply(400,{error:"invalid_object"});
      let body;
      try{body=await request.json();}catch{return reply(400,{error:"invalid_object"});}
      if(!body||Object.keys(body).length!==1||typeof body.data!=="string"||body.data.length>21848)return reply(400,{error:"invalid_object"});
      const decoded=Buffer.from(body.data,"base64");
      if(decoded.length>16384||decoded.toString("base64")!==body.data)return reply(400,{error:"invalid_object"});
      try{records.putObject(owner,id,decoded);}catch(e){if(e.message==="Record idempotency conflict")return reply(409,{error:"object_conflict"});if(e.message==="Private object quota exceeded")return reply(507,{error:"storage_quota_exceeded"});throw e;}
      return reply(200,{id});
    }
    if((kind==="notices"||kind==="receipts")&&method==="GET"){
      if([...url.searchParams.keys()].some(k=>k!=="after")||url.searchParams.getAll("after").length>1)return reply(400,{error:"invalid_query"});
      const after=url.searchParams.get("after")??"";
      if(after&&!idPattern.test(after))return reply(400,{error:"invalid_query"});
      const rows=kind==="notices"?records.listNotices(owner,{after,limit:26}):records.listReceipts(owner,{after,limit:26});
      return reply(200,{[kind]:rows.slice(0,25),nextCursor:rows.length>25?rows[24].id:null});
    }
    if(url.search||request.body)return reply(400,{error:"invalid_notice_request"});
    return records.markRead(owner,id)?reply(200,{id,read:true}):reply(404,{error:"not_found"});
  };
}
