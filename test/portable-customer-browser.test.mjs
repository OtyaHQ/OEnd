import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {openPortableCustomerStack} from "../src/portable/customer-stack.mjs";
import {createCustomerAccountClient} from "../src/portable/customer-account-client.mjs";
import {createLoopbackCustomerRecordsBinding,proxyCustomerRecordsBrowser} from "../src/lib/customer-records-browser.mjs";
const key=()=>randomBytes(32).toString("hex");
test("existing Space browser records contract uses current OID token and rejects cross-origin and cross-account access",async()=>{
  const root=mkdtempSync(join(tmpdir(),"otya-browser-records-")),directory=join(root,"stack"),witnessDirectory=join(root,"witness");
  for(const d of [directory,witnessDirectory])mkdirSync(d,{mode:0o700});
  const keys={jwt:key(),identity:key(),mail:key(),records:key()},password="synthetic-browser-password";
  let stack;
  try{
    stack=await openPortableCustomerStack({directory,witnessDirectory,keys,accounts:[
      {id:"synthetic-first",email:"synthetic-first@local.invalid",otyaId:"3id12345",password},
      {id:"synthetic-second",email:"synthetic-second@local.invalid",otyaId:"3id54321",password}
    ]});
    const client=createCustomerAccountClient(stack.origin);
    const login=async identifier=>{const result=await client.request("signIn",{body:{identifier,password}});assert.equal(result.status,200);return result.data.access_token;};
    const first=await login("3id12345"),second=await login("3id54321");
    const binding=createLoopbackCustomerRecordsBinding(stack.origin);
    assert.throws(()=>createLoopbackCustomerRecordsBinding("https://otya.site"),/loopback/);
    const origin="https://space.otya.site",data=Buffer.from("synthetic browser text").toString("base64");
    const call=(parts,{method="GET",token=first,body,headers={},query="",service=binding}={})=>proxyCustomerRecordsBrowser({parts,accessToken:token,binding:service,request:new Request(origin+"/api/customer-records/"+parts.join("/")+query,{method,headers:{...(["POST","DELETE"].includes(method)?{origin,"sec-fetch-site":"same-origin"}:{}),...(body?{"content-type":"application/json"}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})})});
    assert.equal((await call(["capabilities"],{service:null})).status,404);
    const unmarked={fetch:async()=>Response.json({id:"test",data})};
    assert.equal((await call(["objects","test"],{service:unmarked})).status,503);
    assert.equal((await call(["capabilities"],{token:""})).status,401);
    assert.equal((await call(["capabilities"],{headers:{authorization:"Bearer "+second}})).status,400);
    const caps=await call(["capabilities"]);
    assert.deepEqual(await caps.json(),{mode:"synthetic-rehearsal",objects:true,notices:true,maxObjectBytes:16384});
    assert.equal((await call(["objects","test"],{method:"POST",body:{data},headers:{origin:"https://otya.site"}})).status,403);
    assert.equal((await call(["objects","test"],{method:"POST",body:{data}})).status,200);
    assert.equal((await call(["objects","test"],{token:second})).status,404);
    assert.deepEqual(await (await call(["objects","test"])).json(),{id:"test",data});
    assert.equal((await call(["objects","../test"])).status,404);
    assert.equal((await call(["objects","test"],{query:"?owner=synthetic-second"})).status,400);
    assert.deepEqual(await (await call(["objects"],{token:second})).json(),{objects:[],nextCursor:null});
    assert.deepEqual(await (await call(["objects"])).json(),{objects:[{id:"test",bytes:22}],nextCursor:null});
    assert.equal((await call(["objects","test"],{method:"DELETE",headers:{origin:"https://otya.site"}})).status,403);
    assert.equal((await call(["objects","test"],{method:"DELETE",token:second})).status,404);
    assert.deepEqual(await (await call(["objects","test"],{method:"DELETE"})).json(),{id:"test",deleted:true});
    assert.equal((await call(["objects","test"])).status,404);
    assert.equal((await call(["objects","test"],{method:"POST",body:{data}})).status,409);
    stack.records.publishNotice("synthetic-first","n1","Synthetic private notice");
    assert.deepEqual(await (await call(["notices"],{token:second})).json(),{notices:[]});
    assert.equal((await call(["notices","n1"],{method:"POST",token:second})).status,404);
    assert.equal((await call(["notices","n1"],{method:"POST"})).status,200);
    assert.equal((await (await call(["notices"])).json()).notices[0].read,true);
    await stack.close();stack=null;
    assert.equal((await call(["capabilities"])).status,503);
  }finally{await stack?.close();rmSync(root,{recursive:true,force:true});}
});
