// Explicit reviewed Atlas checkout required through the offline runner.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, realpathSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { snapshotSyntheticIdentity,restoreSyntheticIdentity } from "../auth-worker/portable/cold-recovery.mjs";
import { createSyntheticOidRuntime } from "../auth-worker/portable/runtime.mjs";
import { createCustomerAccountClient } from "../src/portable/customer-account-client.mjs";
import { createOidLoopback,createPortableGateway } from "../src/portable/oend-gateway.mjs";

test("real OEnd route dispatcher, production OID handler and Atlas HTTP backend work together and recover independent archives without cloud bindings",{skip:!process.env.ATLAS_SOURCE_ROOT},async()=>{
  const root=realpathSync(process.env.ATLAS_SOURCE_ROOT);
  const atlasImport=p=>import(pathToFileURL(join(root,"backend",p)).href);
  const {openRehearsalDatabase}=await atlasImport("portable/sqlite-d1.mjs");
  const {bootstrapRehearsal}=await atlasImport("portable/bootstrap.mjs");
  const {createReadOnlyAtlasHost,oidVerificationBinding}=await atlasImport("portable/http-host.mjs");
  const {default:worker}=await atlasImport("src/index.mjs");
  const {publishAtlasBackup,verifyAtlasCopies,restoreAtlasBackup}=await atlasImport("portable/cold-archive.mjs");
  const dir=mkdtempSync(join(tmpdir(),"otya-integration-"));
  const [identityDir,standbyDir,witnessDirectory,copyA,copyB]=["oid","oid-standby","witness","atlas-a","atlas-b"].map(x=>join(dir,x));
  for(const d of [identityDir,standbyDir,witnessDirectory,copyA,copyB])mkdirSync(d,{mode:0o700});
  const key=()=>randomBytes(32).toString("hex");
  const identityKeys={jwtKey:key(),encryptionKey:key(),witnessDirectory},identityArchiveKey=key(),atlasArchiveKey=key();
  let runtime,oid,atlas,gateway,db;
  try{
    const password="synthetic-only-password";
    runtime=await createSyntheticOidRuntime({directory:identityDir,...identityKeys,accounts:[
      {id:"synthetic-owner",email:"synthetic-owner@local.invalid",otyaId:"3id12345",password},
      {id:"synthetic-other",email:"synthetic-other@local.invalid",otyaId:"3id54321",password}
    ]});
    oid=createOidLoopback(runtime);const oidOrigin=await oid.listen();
    const login=(origin,path,identifier)=>fetch(origin+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({identifier,password})});
    const setupLogin=await login(oidOrigin,"/auth/login","3id12345");assert.equal(setupLogin.status,200,await setupLogin.clone().text());
    const token=(await setupLogin.json()).access_token;
    const file=join(dir,"atlas.sqlite");db=openRehearsalDatabase(file);bootstrapRehearsal(db.sqlite);
    const env={DB:db.DB,OID:oidVerificationBinding(oidOrigin),OTYAPOINT_BOOTSTRAP_OWNER_ID:"synthetic-owner",PAYMENT_EXECUTION_ENABLED:"false",PROVIDER_EXECUTION_ENABLED:"false",PHONE_VERIFICATION_ENABLED:"false",ACCOUNT_EVENT_EMAIL_ENABLED:"false"};
    const setup=await worker.fetch(new Request("https://atlas.invalid/v1/companies",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json","idempotency-key":"portable-gateway-001"},body:JSON.stringify({displayName:"Synthetic Company",branchName:"Main",ownerName:"Owner"})}),env);
    assert.equal(setup.status,201,await setup.clone().text());const {company,branch}=(await setup.json()).data;db.close();db=null;
    atlas=createReadOnlyAtlasHost({database:file,oidOrigin});const atlasOrigin=await atlas.listen();
    gateway=createPortableGateway({oidOrigin,atlasOrigin});const origin=await gateway.listen();
    const signedIn=await login(origin,"/v1/auth/login","3id12345");assert.equal(signedIn.status,200,await signedIn.clone().text());
    assert.equal(signedIn.headers.get("x-otya-api-version"),"1");
    assert.match(signedIn.headers.get("cache-control"),/no-store/);
    const session=await signedIn.json();
    const client=createCustomerAccountClient(origin);
    const customer=await client.request("signIn",{body:{identifier:"3id12345",password}});
    assert.equal(customer.status,200);
    assert.equal((await client.request("profile",{token:customer.data.access_token})).status,200);
    assert.equal((await client.request("refresh",{body:{refresh_token:customer.data.refresh_token}})).status,200);
    await assert.rejects(client.request("https://untrusted.invalid"),/Unknown/);
    assert.throws(()=>createCustomerAccountClient("https://untrusted.invalid"),/loopback/);
    const other=await login(origin,"/v1/auth/login","3id54321");assert.equal(other.status,200);
    const otherToken=(await other.json()).access_token;
    const read=(path,access=session.access_token,headers={})=>fetch(origin+path,{headers:{authorization:"Bearer "+access,"x-company-id":company.id,"x-branch-id":branch.id,...headers}});
    const me=await read("/v1/opoint/me");assert.equal(me.status,200,await me.clone().text());
    assert.equal((await me.json()).data.memberships[0].company_id,company.id);
    assert.equal((await read("/v1/opoint/branches")).status,200);
    assert.equal((await read("/v1/opoint/branches",otherToken)).status,403);
    assert.equal((await read("/v1/opoint/me","invalid")).status,401);
    assert.equal((await read("/v1/opoint/me",session.access_token,{origin:"https://untrusted.invalid"})).status,403);
    assert.equal((await fetch(origin+"/v1/opoint/sales",{method:"POST"})).status,404);
    assert.equal((await fetch(origin+"/v1/auth/register",{method:"POST"})).status,404);
    assert.equal((await fetch(origin+"/v1/auth/mcp/internal",{method:"POST"})).status,404);
    assert.equal((await fetch(origin+"/v1/omy-play/health")).status,404);
    // Simulate only the authority outage; never substitute cached authorization.
    await oid.close();oid=null;
    assert.equal((await read("/v1/opoint/me")).status,503);
    assert.equal((await read("/v1/auth/me")).status,503);
    const capabilities=await read("/v1/opoint/capabilities");assert.equal(capabilities.status,200);
    assert.equal((await capabilities.json()).readOnly,true);
    // Explicit cold recovery of both independent stores, rather than a raw
    // copy or identity bypass. All services stop before the archive operation.
    await gateway.close();gateway=null;
    await atlas.close();atlas=null;
    await runtime.close();runtime=null;
    chmodSync(file,0o600);
    const identityBackup=snapshotSyntheticIdentity({directory:identityDir,witnessDirectory,key:identityArchiveKey});
    const atlasBackup=publishAtlasBackup({database:file,key:atlasArchiveKey,directories:[copyA,copyB]});
    assert.equal(verifyAtlasCopies({directories:[copyA,copyB],digest:atlasBackup.digest}).verified,true);
    restoreSyntheticIdentity({directory:standbyDir,witnessDirectory,key:identityArchiveKey,...identityBackup});
    const restoredAtlas=join(dir,"atlas-restored.sqlite");
    assert.equal(restoreAtlasBackup({directory:copyB,database:restoredAtlas,key:atlasArchiveKey,digest:atlasBackup.digest}).restoreVerified,true);
    runtime=await createSyntheticOidRuntime({directory:standbyDir,...identityKeys});
    oid=createOidLoopback(runtime);const recoveredOid=await oid.listen();
    atlas=createReadOnlyAtlasHost({database:restoredAtlas,oidOrigin:recoveredOid});const recoveredAtlas=await atlas.listen();
    gateway=createPortableGateway({oidOrigin:recoveredOid,atlasOrigin:recoveredAtlas});const recoveredOrigin=await gateway.listen();
    const recoveredClient=createCustomerAccountClient(recoveredOrigin);
    const refreshed=await recoveredClient.request("refresh",{body:{refresh_token:session.refresh_token}});
    assert.equal(refreshed.status,200);
    assert.equal((await recoveredClient.request("profile",{token:refreshed.data.access_token})).status,200);
    const restoredRead=await fetch(recoveredOrigin+"/v1/opoint/me",{headers:{authorization:"Bearer "+refreshed.data.access_token,"x-company-id":company.id,"x-branch-id":branch.id}});
    assert.equal(restoredRead.status,200);
    assert.equal((await restoredRead.json()).data.memberships[0].company_id,company.id);
    const denied=await fetch(recoveredOrigin+"/v1/opoint/branches",{headers:{authorization:"Bearer "+otherToken,"x-company-id":company.id}});
    assert.equal(denied.status,403);
    assert.equal((await fetch(recoveredOrigin+"/v1/opoint/sales",{method:"POST"})).status,404);
  }finally{await gateway?.close();await atlas?.close();await oid?.close();await runtime?.close();db?.close();rmSync(dir,{recursive:true,force:true});}
});
