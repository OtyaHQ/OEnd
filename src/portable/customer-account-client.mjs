// Loopback customer account contract for the existing OEnd versioned API.
// No persistent browser token storage, external URL override or retries.
const operations=Object.freeze({
  register:["POST","register"],verifyEmail:["POST","verify-email"],signIn:["POST","login"],
  requestCode:["POST","login/otp/request"],verifyCode:["POST","login/otp/verify"],
  forgotPassword:["POST","forgot-password"],resetPassword:["POST","reset-password"],
  profile:["GET","me"],refresh:["POST","refresh"],logout:["POST","logout"]
});
export function createCustomerAccountClient(origin){
  const base=new URL(origin);
  if(base.protocol!=="http:"||base.hostname!=="127.0.0.1"||!base.port||base.pathname!=="/"||base.username||base.password||base.search||base.hash)throw new Error("Explicit loopback origin required");
  return Object.freeze({async request(operation,{body,token}={}){
    if(!Object.hasOwn(operations,operation))throw new Error("Unknown customer account operation");
    const [method,path]=operations[operation];
    const headers={"accept":"application/json",...(token?{authorization:"Bearer "+token}:{})};
    const data=body===undefined?undefined:JSON.stringify(body);
    if(data!==undefined){if(method==="GET"||Buffer.byteLength(data)>32768)throw new Error("Invalid customer request");headers["content-type"]="application/json";}
    const response=await fetch(new URL("/v1/auth/"+path,base),{method,headers,body:data,redirect:"error",signal:AbortSignal.timeout(10000)});
    const chunks=[];let size=0;
    if(response.body)for await(const chunk of response.body){size+=chunk.byteLength;if(size>1048576)throw new Error("Customer response exceeds limit");chunks.push(Buffer.from(chunk));}
    return {status:response.status,data:size?JSON.parse(Buffer.concat(chunks).toString("utf8")):null};
  }});
}
