import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,chmodSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {runPortableOperator} from "../scripts/portable-customer-operator.mjs";
import {openPortableCustomerStack} from "../src/portable/customer-stack.mjs";
const key=()=>randomBytes(32).toString("hex");
test("operator reads private key files, requires explicit mail confirmation, and performs cold backup and restore",async()=>{
  const root=mkdtempSync(join(tmpdir(),"otya-operator-"));
  const [directory,standby,witnessDirectory,one,two]=["primary","standby","witness","one","two"].map(x=>join(root,x));
  for(const dir of [directory,witnessDirectory,one,two])mkdirSync(dir,{mode:0o700});
  const keys={jwt:key(),identity:key(),mail:key(),records:key()},keyFile=join(root,"archive-key"),configFile=join(root,"config.json");
  writeFileSync(keyFile,key(),{mode:0o600});
  const configure=value=>writeFileSync(configFile,JSON.stringify(value),{mode:0o600});
  let stack;
  try{
    stack=await openPortableCustomerStack({directory,witnessDirectory,keys});
    const active=stack.siteId;
    await stack.close();stack=null;
    configure({directory,witnessDirectory,keyFile,directories:[one,two]});
    chmodSync(keyFile,0o644);
    await assert.rejects(runPortableOperator("backup",configFile),/Unsafe/);
    chmodSync(keyFile,0o600);
    const backup=await runPortableOperator("backup",configFile);
    assert.equal(backup.copies,2);
    configure({directory:standby,witnessDirectory,keyFile,backupDirectory:two,digest:backup.digest});
    const restored=await runPortableOperator("restore",configFile);
    configure({directory:standby,witnessDirectory,expectedActiveSite:active,digest:backup.digest});
    assert.deepEqual(await runPortableOperator("promote",configFile),restored);
    configure({directory:join(root,"unused"),keyFile});
    await assert.rejects(runPortableOperator("mail-drain",configFile),/confirmation/);
    configure({directory:join(root,"unused"),keyFile,unexpected:true});
    await assert.rejects(runPortableOperator("mail-drain",configFile),/configuration/);
  }finally{await stack?.close();rmSync(root,{recursive:true,force:true});}
});
