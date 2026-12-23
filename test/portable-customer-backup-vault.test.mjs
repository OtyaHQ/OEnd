import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {randomBytes} from "node:crypto";
import {openPortableCustomerStack} from "../src/portable/customer-stack.mjs";
import {backupStoppedCustomerStack,readCustomerBackup,replicateCustomerBackup,restoreCustomerBackup,verifyCustomerBackup} from "../src/portable/customer-backup-vault.mjs";
import {promoteCustomerStandby} from "../src/portable/customer-stack-recovery.mjs";
import {createCustomerAccountClient} from "../src/portable/customer-account-client.mjs";
const key=()=>randomBytes(32).toString("hex");
test("immutable independently verified backup copies survive primary-copy loss and restore to selected standby",async()=>{
  const root=mkdtempSync(join(tmpdir(),"otya-vault-"));
  const [primary,standby,witnessDirectory,first,second,scratch,tamperedStandby]=["primary","standby","witness","copy-a","copy-b","scratch","tampered-standby"].map(x=>join(root,x));
  for(const dir of [primary,witnessDirectory,first,second,scratch])mkdirSync(dir,{mode:0o700});
  const keys={jwt:key(),identity:key(),mail:key(),records:key()},backupKey=key();
  const account={id:"synthetic-vault",email:"synthetic-vault@local.invalid",otyaId:"3id12345",password:"synthetic-vault-password"};
  let stack;
  try{
    stack=await openPortableCustomerStack({directory:primary,witnessDirectory,keys,accounts:[account]});
    const sourceSite=stack.siteId,client=createCustomerAccountClient(stack.origin);
    const login=await client.request("signIn",{body:{identifier:account.otyaId,password:account.password}});
    assert.equal(login.status,200);
    const data=Buffer.from("synthetic-vault-data").toString("base64");
    assert.equal((await client.request("putObject",{id:"backup-record",token:login.data.access_token,body:{data}})).status,200);
    const backup=()=>backupStoppedCustomerStack({directory:primary,witnessDirectory,key:backupKey,directories:[first,second]});
    assert.throws(backup,/EEXIST/);
    await stack.close();stack=null;
    const receipt=backup();assert.equal(receipt.copies,2);
    const saved=readCustomerBackup(second,receipt.digest);
    const authority=join(witnessDirectory,"customer-active-site.json");
    const witnessBefore=readFileSync(authority);
    const verify=(key=backupKey)=>verifyCustomerBackup({directories:[first,second],scratchDirectory:scratch,key,digest:receipt.digest});
    assert.deepEqual(verify(),{...receipt,restoreVerified:true});
    assert.deepEqual(readdirSync(scratch),[]);
    assert.throws(()=>verify(key()),/authenticate|bad decrypt/i);
    assert.deepEqual(readdirSync(scratch),[]);
    assert.deepEqual(readFileSync(authority),witnessBefore);
    assert.throws(()=>verifyCustomerBackup({directories:[first,second],scratchDirectory:first,key:backupKey,digest:receipt.digest}),/Separate/);
    restoreCustomerBackup({directory:tamperedStandby,witnessDirectory,key:backupKey,backupDirectory:second,digest:receipt.digest});
    // An otherwise structurally valid SQLite database altered after restore
    // must never be selected as a legitimate copy of the archive.
    const changed=new DatabaseSync(join(tamperedStandby,"records","otya-records.sqlite"));
    try{changed.exec("PRAGMA user_version=99");}finally{changed.close();}
    assert.throws(()=>promoteCustomerStandby({directory:tamperedStandby,witnessDirectory,expectedActiveSite:sourceSite,digest:receipt.digest}),/integrity precondition/);
    assert.deepEqual(readFileSync(authority),witnessBefore);
    assert.equal(replicateCustomerBackup({directories:[first,second],...saved}).copies,2);
    assert.throws(()=>replicateCustomerBackup({directories:[first,first],...saved}),/distinct/);
    const broken=join(first,receipt.digest+".otya-backup");
    writeFileSync(broken,Buffer.alloc(saved.archive.length,0));
    assert.throws(()=>readCustomerBackup(first,receipt.digest),/digest/);
    assert.throws(()=>verify(),/digest/);
    assert.deepEqual(readdirSync(scratch),[]);
    assert.throws(()=>replicateCustomerBackup({directories:[first,second],...saved}),/digest/);
    assert.equal(readFileSync(broken).every(x=>x===0),true);
    assert.throws(()=>restoreCustomerBackup({directory:standby,witnessDirectory,key:backupKey,backupDirectory:second,digest:"0".repeat(64)}));
    const site=restoreCustomerBackup({directory:standby,witnessDirectory,key:backupKey,backupDirectory:second,digest:receipt.digest});
    assert.equal(promoteCustomerStandby({directory:standby,witnessDirectory,expectedActiveSite:sourceSite,digest:receipt.digest}),site);
    stack=await openPortableCustomerStack({directory:standby,witnessDirectory,keys});
    const recovered=createCustomerAccountClient(stack.origin);
    const refresh=await recovered.request("refresh",{body:{refresh_token:login.data.refresh_token}});
    assert.equal(refresh.status,200);
    assert.deepEqual((await recovered.request("getObject",{id:"backup-record",token:refresh.data.access_token})).data,{id:"backup-record",data});
  }finally{await stack?.close();rmSync(root,{recursive:true,force:true});}
});
