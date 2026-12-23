import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash,randomBytes} from "node:crypto";
import {createSyntheticOidRuntime} from "../auth-worker/portable/runtime.mjs";
import {snapshotSyntheticIdentity,restoreSyntheticIdentity} from "../auth-worker/portable/cold-recovery.mjs";
const key=()=>randomBytes(32).toString("hex");
test("cold standby restores real OID session and refuses simultaneous writers or corrupt archives",async()=>{
  const root=mkdtempSync(join(tmpdir(),"otya-recovery-"));
  const [primary,standby,witnessDirectory]=["primary","standby","witness"].map(x=>join(root,x));
  for(const d of [primary,standby,witnessDirectory])mkdirSync(d,{mode:0o700});
  const keys={jwtKey:key(),encryptionKey:key(),witnessDirectory},backupKey=key();
  let runtime;
  const post=(route,data)=>runtime.fetch(new Request("https://oid.internal/auth/"+route,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)}));
  try{
    const password="synthetic-recovery-password";
    runtime=await createSyntheticOidRuntime({...keys,directory:primary,accounts:[{id:"synthetic-recovery",email:"synthetic-recovery@local.invalid",otyaId:"3id12345",password}]});
    const login=await post("login",{identifier:"3id12345",password});assert.equal(login.status,200);const session=await login.json();
    await assert.rejects(createSyntheticOidRuntime({...keys,directory:standby}),/EEXIST/);
    assert.throws(()=>snapshotSyntheticIdentity({directory:primary,witnessDirectory,key:backupKey}),/EEXIST/);
    await runtime.close();runtime=null;
    const backup=snapshotSyntheticIdentity({directory:primary,witnessDirectory,key:backupKey});
    assert.equal(backup.archive.includes(Buffer.from("synthetic-recovery@local.invalid")),false);
    const args={directory:standby,witnessDirectory,key:backupKey,...backup};
    assert.throws(()=>restoreSyntheticIdentity({...args,digest:"bad"}),/digest/);
    assert.throws(()=>restoreSyntheticIdentity({...args,key:key()}));
    const tampered=Buffer.from(backup.archive);tampered[12]^=1;
    assert.throws(()=>restoreSyntheticIdentity({...args,archive:tampered,digest:createHash("sha256").update(tampered).digest("hex")}));
    restoreSyntheticIdentity(args);
    assert.throws(()=>restoreSyntheticIdentity(args),/EEXIST/);
    runtime=await createSyntheticOidRuntime({...keys,directory:standby});
    assert.equal((await post("refresh",{refresh_token:session.refresh_token})).status,200);
    await assert.rejects(createSyntheticOidRuntime({...keys,directory:primary}),/EEXIST/);
  }finally{await runtime?.close();rmSync(root,{recursive:true,force:true});}
});
