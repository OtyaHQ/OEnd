import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync,readFileSync,realpathSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {randomBytes} from "node:crypto";
import {execFileSync} from "node:child_process";
import {request as httpsRequest} from "node:https";
import {createSyntheticOidRuntime} from "../auth-worker/portable/runtime.mjs";
import {createOidLoopback,createPortableGateway} from "../src/portable/oend-gateway.mjs";
import {openMailOutbox} from "../src/portable/mail-outbox.mjs";
import {openPrivateRecords} from "../src/portable/private-records.mjs";
import {createPortableAtlasWeb,createPortableCustomerHttps} from "../apps/oweb/portable/https-host.mjs";

test("real Atlas Web and Otya customer HTTPS surfaces share OID without cloud services or staff data leaks",{skip:!process.env.ATLAS_SOURCE_ROOT},async()=>{
  const root=realpathSync(process.env.ATLAS_SOURCE_ROOT);
  const load=p=>import(pathToFileURL(join(root,"backend",p)).href);
  const {openRehearsalDatabase}=await load("portable/sqlite-d1.mjs");
  const {bootstrapRehearsal}=await load("portable/bootstrap.mjs");
  const {createReadOnlyAtlasHost,oidVerificationBinding}=await load("portable/http-host.mjs");
  const {default:worker}=await load("src/index.mjs");
  const dir=mkdtempSync(join(tmpdir(),"otya-staff-tls-"));let oid,runtime,atlas,web,app,gateway,db,mail,records;
  const key=()=>randomBytes(32).toString("hex"),owner="synthetic-owner",customer="synthetic-customer",visitor="synthetic-visitor",email=id=>id+"@local.invalid";
  try{
    for(const name of ["oid","mail","records"])mkdirSync(join(dir,name),{mode:0o700});
    mail=openMailOutbox(join(dir,"mail"),{key:key()});records=openPrivateRecords(join(dir,"records"),{key:key()});
    runtime=await createSyntheticOidRuntime({directory:join(dir,"oid"),jwtKey:key(),encryptionKey:key(),mailTransport:mail.transport,
      accounts:[{id:owner,email:email(owner),otyaId:"3id12345",password:"synthetic-only-password"},{id:customer,email:email(customer),otyaId:"3id54321",password:"synthetic-only-password"},{id:visitor,email:email(visitor),otyaId:"3id67890",password:"synthetic-only-password"}]});
    oid=createOidLoopback(runtime);const oidOrigin=await oid.listen();
    const login=await fetch(oidOrigin+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({identifier:"3id12345",password:"synthetic-only-password"})});
    assert.equal(login.status,200);const token=(await login.json()).access_token;
    const file=join(dir,"atlas.sqlite");db=openRehearsalDatabase(file);bootstrapRehearsal(db.sqlite);
    const setup=await worker.fetch(new Request("https://atlas.invalid/v1/companies",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json","idempotency-key":"atlas-web-setup-001"},body:JSON.stringify({displayName:"Synthetic Company",branchName:"Main",ownerName:"Owner"})}),
      {DB:db.DB,OID:oidVerificationBinding(oidOrigin),OTYAPOINT_BOOTSTRAP_OWNER_ID:owner,PAYMENT_EXECUTION_ENABLED:"false",PROVIDER_EXECUTION_ENABLED:"false",PHONE_VERIFICATION_ENABLED:"false",ACCOUNT_EVENT_EMAIL_ENABLED:"false"});
    assert.equal(setup.status,201,await setup.clone().text());const {company}=(await setup.json()).data;db.close();db=null;
    atlas=createReadOnlyAtlasHost({database:file,oidOrigin});const atlasOrigin=await atlas.listen();
    gateway=createPortableGateway({oidOrigin,atlasOrigin,records});const gatewayOrigin=await gateway.listen();
    const keyFile=join(dir,"tls.key"),certFile=join(dir,"tls.crt");
    execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1","-keyout",keyFile,"-out",certFile],{stdio:"ignore"});
    const tls={cert:readFileSync(certFile),key:readFileSync(keyFile)};
    web=createPortableAtlasWeb({oidOrigin,atlasOrigin,...tls});const webOrigin=await web.listen();
    app=createPortableCustomerHttps({gatewayOrigin,...tls});const appOrigin=await app.listen();
    const call=(origin,path,{method="GET",body,cookie,requestOrigin,auth}={})=>new Promise((resolve,reject)=>{
      const data=body===undefined?null:Buffer.from(JSON.stringify(body));
      const req=httpsRequest(origin+path,{method,ca:tls.cert,headers:{...(cookie?{cookie}:{}),...(auth?{authorization:"Bearer "+auth}:{}),...(requestOrigin?{origin:requestOrigin}:{}),...(data?{"content-type":"application/json","content-length":data.length}:{})}},res=>{
        const chunks=[];res.on("data",c=>chunks.push(c));res.on("end",()=>{const text=Buffer.concat(chunks).toString();let json;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,headers:res.headers,text,json});});
      });req.on("error",reject);req.end(data??undefined);
    });
    const staff=(path,options)=>call(webOrigin,path,options),client=(path,options)=>call(appOrigin,path,options);
    const home=await staff("/");assert.equal(home.status,200);assert.match(home.text,/Atlas Web/);assert.match(home.headers["content-security-policy"],/frame-ancestors 'none'/);
    assert.equal((await staff("/src/main.js")).status,200);assert.equal((await staff("/src/worker.mjs")).status,404);
    assert.equal((await staff("/api/opoint/staff?companyId="+company.id)).status,401);
    assert.equal((await staff("/api/auth/otp/request",{method:"POST",body:{email:email(owner)},requestOrigin:"https://untrusted.invalid"})).status,403);
    const codeFor=id=>mail.syntheticInbox().filter(m=>m.subject==="Your Otya sign-in code"&&m.to.includes(email(id))).at(-1).text.match(/\b[A-Z][0-9]{4}\b/)[0];
    const staffSignIn=async id=>{
      assert.equal((await staff("/api/auth/otp/request",{method:"POST",body:{email:email(id)},requestOrigin:webOrigin})).status,202);
      const result=await staff("/api/auth/otp/verify",{method:"POST",body:{email:email(id),code:codeFor(id)},requestOrigin:webOrigin});
      assert.equal(result.status,200,result.text);assert.deepEqual(result.json,{ok:true});assert.equal(result.headers["set-cookie"].length,2);
      for(const cookie of result.headers["set-cookie"])assert.match(cookie,/Secure; HttpOnly; SameSite=Lax/);
      return result.headers["set-cookie"].map(x=>x.split(";")[0]).join("; ");
    };
    const ownerCookie=await staffSignIn(owner);
    const session=await staff("/api/session",{cookie:ownerCookie});assert.equal(session.status,200,session.text);assert.equal(session.json.memberships[0].company_id,company.id);
    for(const route of ["branches","products","staff","workforce/my-assignments","overview"]){
      const result=await staff("/api/opoint/"+route+"?companyId="+company.id,{cookie:ownerCookie});assert.equal(result.status,200,route+" "+result.text);
      if(route==="overview")assert.equal(result.json.data.sales.completedAmountUGX,0);
    }
    const customerCookie=await staffSignIn(visitor);
    assert.deepEqual((await staff("/api/session",{cookie:customerCookie})).json.memberships,[]);
    assert.equal((await staff("/api/opoint/staff?companyId="+company.id,{cookie:customerCookie})).status,403);
    assert.equal((await staff("/api/opoint/overview?companyId="+company.id,{cookie:customerCookie})).status,403);
    assert.equal((await staff("/api/opoint/products",{method:"POST",body:{},cookie:ownerCookie,requestOrigin:webOrigin})).status,404);
    // Native app contract calls through HTTPS, no cookies or direct Atlas APIs.
    assert.equal((await client("/v1/auth/login/otp/request",{method:"POST",body:{email:email(customer)},requestOrigin:"https://foreign.invalid"})).status,403);
    assert.equal((await client("/v1/auth/login/otp/request",{method:"POST",body:{email:email(customer)}})).status,202);
    const signed=await client("/v1/auth/login/otp/verify",{method:"POST",body:{email:email(customer),code:codeFor(customer)}});
    assert.equal(signed.status,200,signed.text);const auth=signed.json.access_token;
    assert.equal((await client("/v1/auth/me",{auth})).status,200);
    records.publishNotice(customer,"customer-notice","Synthetic private customer message");records.publishNotice(owner,"owner-notice","Synthetic private owner message");
    const notices=await client("/v1/customer/notices",{auth});assert.equal(notices.status,200);assert.deepEqual(notices.json.notices.map(x=>x.id),["customer-notice"]);
    assert.equal((await client("/v1/opoint/staff?companyId="+company.id,{auth})).status,404);
    const renew=await client("/v1/auth/refresh",{method:"POST",body:{refresh_token:signed.json.refresh_token}});assert.equal(renew.status,200);
    assert.equal((await client("/v1/auth/logout",{method:"POST",body:{refresh_token:signed.json.refresh_token}})).status,200);
    assert.equal((await client("/v1/auth/refresh",{method:"POST",body:{refresh_token:signed.json.refresh_token}})).status,401);
    assert.equal((await staff("/api/logout",{method:"POST",body:{},cookie:ownerCookie,requestOrigin:webOrigin})).status,200);
    await oid.close();oid=null;assert.equal((await staff("/api/session",{cookie:customerCookie})).status,503);
  }finally{await app?.close();await web?.close();await gateway?.close();await atlas?.close();await oid?.close();await runtime?.close();db?.close();records?.close();mail?.close();rmSync(dir,{recursive:true,force:true});}
});
