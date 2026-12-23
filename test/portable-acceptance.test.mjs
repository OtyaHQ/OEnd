import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {request} from "node:https";
import {startAcceptance} from "../scripts/portable-acceptance.mjs";

test("manual acceptance launcher uses real isolated staff and customer services and removes only its scratch data",{skip:!process.env.ATLAS_SOURCE_ROOT},async()=>{
  const env=await startAcceptance(process.env.ATLAS_SOURCE_ROOT);
  const ca=readFileSync(env.certFile);
  const call=(origin,path,{body,token,cookie,originHeader}={})=>new Promise((resolve,reject)=>{
    const data=body===undefined?undefined:Buffer.from(JSON.stringify(body));
    const req=request(origin+path,{ca,method:data?"POST":"GET",headers:{...(data?{"content-type":"application/json","content-length":data.length}:{}),...(token?{authorization:"Bearer "+token}:{}),...(cookie?{cookie}:{}),...(originHeader?{origin:originHeader}:{})}},res=>{
      const chunks=[];res.on("data",chunk=>chunks.push(chunk));res.on("end",()=>{
        const text=Buffer.concat(chunks).toString();let json;try{json=JSON.parse(text);}catch{}
        resolve({status:res.statusCode,text,json,headers:res.headers});
      });
    });req.on("error",reject);req.end(data);
  });
  try{
    assert.match(env.atlasWeb,/^https:\/\/127\.0\.0\.1:/);
    assert.match(env.customerApi,/^https:\/\/127\.0\.0\.1:/);
    assert.match((await call(env.atlasWeb,"/")).text,/Atlas Web/);
    assert.equal((await call(env.atlasWeb,"/api/auth/otp/request",{body:{email:env.emails.staff},originHeader:env.atlasWeb})).status,202);
    const code=env.code("staff");assert.match(code,/^[A-Z][0-9]{4}$/);
    const staff=await call(env.atlasWeb,"/api/auth/otp/verify",{body:{email:env.emails.staff,code},originHeader:env.atlasWeb});
    assert.equal(staff.status,200);
    const cookie=staff.headers["set-cookie"].map(x=>x.split(";")[0]).join("; ");
    const session=await call(env.atlasWeb,"/api/session",{cookie});
    assert.equal(session.status,200);assert.equal(session.json.memberships.length,1);
    assert.equal((await call(env.customerApi,"/v1/auth/login/otp/request",{body:{email:env.emails.customer}})).status,202);
    const customer=await call(env.customerApi,"/v1/auth/login/otp/verify",{body:{email:env.emails.customer,code:env.code("customer")}});
    assert.equal(customer.status,200);const token=customer.json.access_token;
    assert.equal((await call(env.customerApi,"/v1/customer/notices",{token})).json.notices[0].id,"demo-notice");
    assert.equal((await call(env.customerApi,"/v1/customer/receipts",{token})).json.receipts[0].totalAmount,3000);
    assert.equal((await call(env.customerApi,"/v1/customer/objects",{token})).json.objects[0].id,"demo-record");
    assert.equal((await call(env.customerApi,"/v1/opoint/staff",{token})).status,404);
  }finally{await env.close();}
  assert.equal(existsSync(env.certFile),false);
});
