import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA_SQL } from "../src/db.ts";
import { signJwt } from "../src/crypto.ts";
import { createIdentityRehearsal, readRehearsalKey } from "../portable/identity-host.mjs";

test("OID private host uses the existing signing contract, denies expired/unknown/forged users and preserves database", async () => {
  const dir=mkdtempSync(join(tmpdir(),"otya-oid-"));
  const database=join(dir,"oid.sqlite"), key=randomBytes(32).toString("hex"), keyFile=join(dir,"key");
  const db=new DatabaseSync(database);
  let host;
  try {
    db.exec(SCHEMA_SQL);
    db.prepare("INSERT INTO users(id,email,is_verified) VALUES(?,?,1)").run("synthetic-owner","owner@local.invalid");
    writeFileSync(keyFile,key,{mode:0o600});
    assert.equal(readRehearsalKey(keyFile),key);
    chmodSync(keyFile,0o644);
    assert.throws(()=>readRehearsalKey(keyFile),/private/);
    host=createIdentityRehearsal({database,key});
    const origin=await host.listen();
    const now=Math.floor(Date.now()/1000);
    const signed=(claims={},secret=key)=>signJwt({sub:"synthetic-owner",email:"owner@local.invalid",iat:now,exp:now+900,...claims},secret);
    const verify=token=>fetch(origin+"/auth/verify",{headers:token?{authorization:"Bearer "+token}:{}});
    const r=await verify(await signed());
    assert.equal(r.status,200);
    assert.deepEqual(await r.json(),{ok:true,user_id:"synthetic-owner",email:"owner@local.invalid",email_verified:true});
    assert.equal((await verify()).status,401);
    assert.equal((await verify(await signed({sub:"synthetic-unknown"}))).status,401);
    assert.equal((await verify(await signed({iat:now-1000,exp:now-1}))).status,401);
    assert.equal((await verify(await signed({},randomBytes(32).toString("hex")))).status,401);
    assert.equal((await verify(await signed({email:"changed@local.invalid"}))).status,200);
    assert.equal((await (await verify(await signed({email:"changed@local.invalid"}))).json()).email_verified,false);
    assert.equal((await fetch(origin+"/auth/login",{method:"POST"})).status,405);
    assert.equal((await fetch(origin+"/auth/verify?x=1")).status,404);
    db.prepare("DELETE FROM users WHERE id=?").run("synthetic-owner");
    assert.equal((await verify(await signed())).status,401);
    await host.close(); host=null;
    db.prepare("INSERT INTO users(id) VALUES(?)").run("real-user");
    assert.throws(()=>createIdentityRehearsal({database,key}),/Non-synthetic/);
  } finally { await host?.close(); db.close(); rmSync(dir,{recursive:true,force:true}); }
});
