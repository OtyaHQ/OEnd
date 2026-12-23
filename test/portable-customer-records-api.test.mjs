import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {createSyntheticOidRuntime} from "../auth-worker/portable/runtime.mjs";
import {createOidLoopback,createPortableGateway} from "../src/portable/oend-gateway.mjs";
import {openPrivateRecords} from "../src/portable/private-records.mjs";
import {createCustomerAccountClient} from "../src/portable/customer-account-client.mjs";
const key=()=>randomBytes(32).toString("hex");
test("customer app contract uses real OID, independent records and notices, and fails closed on identity outage",async()=>{
  const root=mkdtempSync(join(tmpdir(),"otya-customer-")),identity=join(root,"identity"),directory=join(root,"records");
  for(const path of [identity,directory])mkdirSync(path,{mode:0o700});
  let runtime,oid,gateway,records;
  try{
    const password="synthetic-customer-password";
    runtime=await createSyntheticOidRuntime({directory:identity,jwtKey:key(),encryptionKey:key(),accounts:[
      {id:"synthetic-owner",email:"synthetic-owner@local.invalid",otyaId:"3id12345",password},
      {id:"synthetic-other",email:"synthetic-other@local.invalid",otyaId:"3id54321",password}
    ]});
    records=openPrivateRecords(directory,{key:key()});
    oid=createOidLoopback(runtime);const oidOrigin=await oid.listen();
    gateway=createPortableGateway({oidOrigin,atlasOrigin:oidOrigin,records});
    const origin=await gateway.listen(),client=createCustomerAccountClient(origin);
    const login=async identifier=>{const result=await client.request("signIn",{body:{identifier,password}});assert.equal(result.status,200);return result.data.access_token;};
    const owner=await login("3id12345"),other=await login("3id54321");
    const data=Buffer.from("synthetic document").toString("base64");
    assert.equal((await client.request("putObject",{token:owner,id:"doc",body:{data}})).status,200);
    assert.equal((await client.request("putObject",{token:owner,id:"doc",body:{data}})).status,200);
    assert.equal((await client.request("putObject",{token:owner,id:"doc",body:{data:"YQ=="}})).status,409);
    assert.equal((await client.request("putObject",{token:other,id:"doc",body:{data,owner:"synthetic-owner"}})).status,400);
    assert.deepEqual((await client.request("getObject",{token:owner,id:"doc"})).data,{id:"doc",data});
    assert.equal((await client.request("getObject",{token:other,id:"doc"})).status,404);
    assert.equal((await client.request("getObject",{id:"doc"})).status,401);
    assert.deepEqual((await client.request("listObjects",{token:other})).data,{objects:[],nextCursor:null});
    assert.deepEqual((await client.request("listObjects",{token:owner})).data,{objects:[{id:"doc",bytes:18}],nextCursor:null});
    for(let i=0;i<26;i++)assert.equal((await client.request("putObject",{token:owner,id:"page-"+String(i).padStart(2,"0"),body:{data:"YQ=="}})).status,200);
    const page=(await client.request("listObjects",{token:owner})).data;
    assert.equal(page.objects.length,25);assert.equal(page.nextCursor,"page-23");
    assert.deepEqual((await client.request("listObjects",{token:owner,after:page.nextCursor})).data,{objects:[{id:"page-24",bytes:1},{id:"page-25",bytes:1}],nextCursor:null});
    assert.equal((await client.request("deleteObject",{token:other,id:"doc"})).status,404);
    assert.deepEqual((await client.request("deleteObject",{token:owner,id:"doc"})).data,{id:"doc",deleted:true});
    assert.equal((await client.request("deleteObject",{token:owner,id:"doc"})).status,200);
    assert.equal((await client.request("getObject",{token:owner,id:"doc"})).status,404);
    assert.equal((await client.request("putObject",{token:owner,id:"doc",body:{data}})).status,409);
    records.publishNotice("synthetic-owner","notice-a","Synthetic notice");
    assert.deepEqual((await client.request("listNotices",{token:other})).data,{notices:[],nextCursor:null});
    assert.deepEqual((await client.request("listNotices",{token:owner})).data,{notices:[{id:"notice-a",text:"Synthetic notice",read:false}],nextCursor:null});
    assert.equal((await client.request("markNoticeRead",{token:other,id:"notice-a"})).status,404);
    assert.equal((await client.request("markNoticeRead",{token:owner,id:"notice-a"})).status,200);
    assert.equal((await client.request("listNotices",{token:owner})).data.notices[0].read,true);
    assert.equal((await fetch(origin+"/v1/customer/objects/doc",{headers:{authorization:"Bearer "+owner,origin:"https://untrusted.invalid"}})).status,403);
    await oid.close();oid=null;
    assert.equal((await client.request("getObject",{token:owner,id:"doc"})).status,503);
  }finally{await gateway?.close();await oid?.close();await runtime?.close();records?.close();rmSync(root,{recursive:true,force:true});}
});
