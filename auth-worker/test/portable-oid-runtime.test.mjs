import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHmac,randomBytes } from "node:crypto";
import { openIdentityStorage } from "../portable/sqlite-storage.mjs";
import { createSyntheticOidRuntime } from "../portable/runtime.mjs";
import { createOidLoopback } from "../../src/portable/oend-gateway.mjs";
import { signJwt } from "../src/crypto.ts";

const keys=()=>({jwtKey:randomBytes(32).toString("hex"),encryptionKey:randomBytes(32).toString("hex")});
const password="synthetic-only-password";
const owner={id:"synthetic-owner",email:"synthetic-owner@local.invalid",otyaId:"3id12345",password};
function totp(secret){
  let bits=0,value=0;const bytes=[];
  for(const c of secret){value=(value<<5)|"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);bits+=5;if(bits>=8){bytes.push((value>>>(bits-8))&255);bits-=8;}}
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const h=createHmac("sha1",Buffer.from(bytes)).update(counter).digest(),offset=h.at(-1)&15;
  return String((h.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,"0");
}
test("SQLite D1/KV persists and enforces TTL, key pagination, batch rollback and process lock",async()=>{
  const directory=mkdtempSync(join(tmpdir(),"oid-storage-"));let now=1000,s;
  try{
    s=openIdentityStorage(directory,{now:()=>now});
    assert.throws(()=>openIdentityStorage(directory),/EEXIST/);
    await s.DB.exec("CREATE TABLE sample(id INTEGER PRIMARY KEY)");
    await assert.rejects(s.DB.batch([s.DB.prepare("INSERT INTO sample VALUES(?)").bind(1),s.DB.prepare("INSERT INTO sample VALUES(?)").bind(1)]),/UNIQUE/);
    assert.equal(await s.DB.prepare("SELECT count(*) AS n FROM sample").first("n"),0);
    await s.KV.put("p:a","a",{expirationTtl:1});await s.KV.put("p:b","b");await s.KV.put("p:c","c");await s.KV.put("q:a","q");
    const first=await s.KV.list({prefix:"p:",limit:1});assert.deepEqual(first.keys,[{name:"p:a"}]);assert.equal(first.list_complete,false);
    const next=await s.KV.list({prefix:"p:",limit:2,cursor:first.cursor});assert.deepEqual(next.keys,[{name:"p:b"},{name:"p:c"}]);assert.equal(next.list_complete,true);
    await assert.rejects(s.KV.list({prefix:"q:",cursor:first.cursor}),/Invalid cursor/);
    now+=1001;assert.equal(await s.KV.get("p:a"),null);
    s.close();s=openIdentityStorage(directory,{now:()=>now});assert.equal(await s.KV.get("p:b"),"b");assert.equal(await s.KV.get("p:a"),null);
  }finally{s?.close();rmSync(directory,{recursive:true,force:true});}
});
test("actual OID production worker signs in, enforces MFA, consumes recovery codes, revokes refresh sessions and survives restart",async()=>{
  const directory=mkdtempSync(join(tmpdir(),"oid-auth-")),secret=keys();
  let runtime,host,origin;
  const start=async(accounts=[])=>{runtime=await createSyntheticOidRuntime({directory,...secret,accounts});host=createOidLoopback(runtime);origin=await host.listen();};
  const stop=async()=>{await host?.close();await runtime?.close();host=runtime=null;};
  const call=(path,{method="GET",token,body}={})=>fetch(origin+path,{method,headers:{...(token?{authorization:"Bearer "+token}:{}),...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const post=(path,body,token)=>call(path,{method:"POST",body,token});
  const login=fields=>post("/auth/login",{identifier:owner.otyaId,password,...fields});
  try{
    await start([owner]);
    assert.equal((await login({password:"incorrect-password"})).status,401);
    const logged=await login({});assert.equal(logged.status,200,await logged.clone().text());const first=await logged.json();
    assert.equal(first.user.id,owner.id);assert.equal((await call("/auth/verify",{token:first.access_token})).status,200);
    assert.equal((await call("/auth/sessions",{token:first.access_token})).status,200);
    assert.equal((await post("/auth/refresh",{refresh_token:first.refresh_token})).status,200);
    await stop();await start();
    assert.equal((await post("/auth/refresh",{refresh_token:first.refresh_token})).status,200);
    const setup=await post("/auth/2fa/setup",{},first.access_token);assert.equal(setup.status,200,await setup.clone().text());
    const {secret:totpSecret}=await setup.json();
    const enabled=await post("/auth/2fa/enable",{code:totp(totpSecret)},first.access_token);assert.equal(enabled.status,200,await enabled.clone().text());
    const {recovery_codes}=await enabled.json();assert.ok(recovery_codes.length>1);
    assert.equal((await post("/auth/refresh",{refresh_token:first.refresh_token})).status,401);
    assert.equal((await login({})).status,401);
    const authenticated=await login({totp_code:totp(totpSecret)});assert.equal(authenticated.status,200,await authenticated.clone().text());
    const session=await authenticated.json();
    const recovered=await login({recovery_code:recovery_codes[0]});assert.equal(recovered.status,200,await recovered.clone().text());
    const recoveredSession=await recovered.json();
    assert.equal((await login({recovery_code:recovery_codes[0]})).status,401);
    const revoked=await post("/auth/sessions/revoke-all",{},session.access_token);assert.equal(revoked.status,200,await revoked.clone().text());
    assert.equal((await post("/auth/refresh",{refresh_token:session.refresh_token})).status,401);
    assert.equal((await post("/auth/refresh",{refresh_token:recoveredSession.refresh_token})).status,401);
    const unknown=await signJwt({sub:"synthetic-missing",email:null,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+600},secret.jwtKey);
    assert.equal((await call("/auth/verify",{token:unknown})).status,401);
    assert.equal((await post("/auth/register",{})).status,404);
  }finally{await stop();rmSync(directory,{recursive:true,force:true});}
});

test("production OID verification returns controlled 503 on identity lookup outage and 401 for a missing identity",async()=>{
  const {loadIdentityWorker}=await import("../portable/load-worker.mjs");
  const worker=await loadIdentityWorker(),{jwtKey}=keys(),now=Math.floor(Date.now()/1000);
  const token=await signJwt({sub:owner.id,email:owner.email,iat:now,exp:now+600},jwtKey);
  const request=()=>new Request("https://oid.internal/auth/verify",{headers:{authorization:"Bearer "+token}});
  const environment={AUTH_JWT_SECRET:jwtKey,AUTH_KV:{},AUTH_DB:{prepare(_sql){
    return {async all(){return {results:[]};},bind(){return {async first(){throw new Error("synthetic database outage");}};}};
  }}};
  const unavailable=await worker.fetch(request(),environment);
  assert.equal(unavailable.status,503);
  assert.equal((await unavailable.json()).ok,false);
  assert.match(unavailable.headers.get("cache-control"),/no-store/);
  environment.AUTH_DB={prepare(){return {async all(){return {results:[]};},bind(){return {async first(){return null;}};}};}};
  assert.equal((await worker.fetch(request(),environment)).status,401);
});
