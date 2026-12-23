// Run explicitly with ATLAS_SOURCE_ROOT pointing to a reviewed Atlas checkout.
// Real OID and Atlas loopback HTTP hosts; no provider traffic, no live accounts.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA_SQL } from "../auth-worker/src/db.ts";
import { signJwt } from "../auth-worker/src/crypto.ts";
import { createIdentityRehearsal } from "../auth-worker/portable/identity-host.mjs";

test("real OID and Atlas hosts interoperate with signed identity, membership, read-only data and fail-closed outage", {skip: !process.env.ATLAS_SOURCE_ROOT}, async () => {
  const root=realpathSync(process.env.ATLAS_SOURCE_ROOT);
  const atlasImport=p=>import(pathToFileURL(join(root,"backend",p)).href);
  const { openRehearsalDatabase }=await atlasImport("portable/sqlite-d1.mjs");
  const { bootstrapRehearsal }=await atlasImport("portable/bootstrap.mjs");
  const { createReadOnlyAtlasHost, oidVerificationBinding }=await atlasImport("portable/http-host.mjs");
  const { default:worker }=await atlasImport("src/index.mjs");
  const dir=mkdtempSync(join(tmpdir(),"otya-cross-"));
  const identityFile=join(dir,"identity.sqlite"), atlasFile=join(dir,"atlas.sqlite");
  const key=randomBytes(32).toString("hex"), oidDb=new DatabaseSync(identityFile);
  let atlasDb, oid, atlas;
  try {
    oidDb.exec(SCHEMA_SQL);
    for (const id of ["synthetic-owner","synthetic-other"]) oidDb.prepare("INSERT INTO users (id,email,is_verified) VALUES (?,?,1)").run(id,id+"@local.invalid");
    oid=createIdentityRehearsal({database:identityFile,key});
    const oidOrigin=await oid.listen();
    const now=Math.floor(Date.now()/1000);
    const bearer=async sub=>"Bearer "+await signJwt({sub,email:sub+"@local.invalid",iat:now,exp:now+900},key);
    const owner=await bearer("synthetic-owner"), other=await bearer("synthetic-other");
    atlasDb=openRehearsalDatabase(atlasFile);
    bootstrapRehearsal(atlasDb.sqlite);
    // Prepare data using the actual authorized Atlas bootstrap handler; no writes via HTTP host.
    const env={DB:atlasDb.DB,OID:oidVerificationBinding(oidOrigin),OTYAPOINT_BOOTSTRAP_OWNER_ID:"synthetic-owner",PAYMENT_EXECUTION_ENABLED:"false",PROVIDER_EXECUTION_ENABLED:"false",PHONE_VERIFICATION_ENABLED:"false",ACCOUNT_EVENT_EMAIL_ENABLED:"false"};
    const setup=await worker.fetch(new Request("https://atlas.invalid/v1/companies",{method:"POST",headers:{authorization:owner,"content-type":"application/json","idempotency-key":"otya-cross-setup-001"},body:JSON.stringify({displayName:"Synthetic Company",branchName:"Main",ownerName:"Test Owner"})}),env);
    assert.equal(setup.status,201,await setup.clone().text());
    const { company,branch }=(await setup.json()).data;
    atlasDb.close(); atlasDb=null;
    atlas=createReadOnlyAtlasHost({database:atlasFile,oidOrigin});
    const origin=await atlas.listen();
    const read=(path,authorization=owner,method="GET")=>fetch(origin+path,{method,headers:{authorization,"x-company-id":company.id,"x-branch-id":branch.id}});
    assert.equal((await read("/health")).status,200);
    const me=await read("/v1/me");
    assert.equal(me.status,200);
    assert.equal((await me.json()).data.memberships[0].company_id,company.id);
    assert.equal((await read("/v1/branches")).status,200);
    assert.equal((await read("/v1/branches",other)).status,403);
    assert.equal((await read("/v1/products",owner,"POST")).status,405);
    assert.equal((await read("/v1/me","Bearer invalid")).status,401);
    oidDb.prepare("DELETE FROM users WHERE id=?").run("synthetic-owner");
    assert.equal((await read("/v1/me")).status,401);
    await oid.close(); oid=null;
    assert.equal((await read("/v1/me")).status,503);
    assert.equal((await read("/health")).status,200);
  } finally {
    await atlas?.close(); await oid?.close(); atlasDb?.close(); oidDb.close();
    rmSync(dir,{recursive:true,force:true});
  }
});
