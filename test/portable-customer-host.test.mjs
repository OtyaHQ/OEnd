import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,chmodSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {openConfiguredCustomerHost} from "../scripts/portable-customer-host.mjs";
import {createCustomerAccountClient} from "../src/portable/customer-account-client.mjs";
test("private operator host config starts independent customer service, refuses insecure keys and preserves accounts on restart",async()=>{
  const root=mkdtempSync(join(tmpdir(),"otya-host-")),directory=join(root,"customer"),witnessDirectory=join(root,"witness"),configFile=join(root,"host.json");
  for(const d of [directory,witnessDirectory])mkdirSync(d,{mode:0o700});
  const keyFiles=Object.fromEntries(["jwt","identity","mail","records"].map(name=>{const path=join(root,name);writeFileSync(path,randomBytes(32).toString("hex"),{mode:0o600});return [name,path];}));
  const configure=extra=>writeFileSync(configFile,JSON.stringify({directory,witnessDirectory,port:0,keyFiles,...extra}),{mode:0o600});
  let stack;
  try{
    configure({port:80});await assert.rejects(openConfiguredCustomerHost(configFile),/port/);
    configure({});chmodSync(keyFiles.mail,0o644);await assert.rejects(openConfiguredCustomerHost(configFile),/Unsafe/);chmodSync(keyFiles.mail,0o600);
    stack=await openConfiguredCustomerHost(configFile);const site=stack.siteId;
    assert.equal(new URL(stack.origin).hostname,"127.0.0.1");
    const client=createCustomerAccountClient(stack.origin),email="synthetic-host@local.invalid",password="synthetic-host-password";
    const {TERMS_VERSION,PRIVACY_VERSION}=await import("../auth-worker/src/consent.ts");
    const registration=await client.request("register",{body:{email,password,terms_accepted:true,privacy_accepted:true,terms_version:TERMS_VERSION,privacy_version:PRIVACY_VERSION}});
    assert.equal(registration.status,201);
    await stack.close();stack=null;
    stack=await openConfiguredCustomerHost(configFile);assert.equal(stack.siteId,site);
    assert.equal((await createCustomerAccountClient(stack.origin).request("signIn",{body:{identifier:email,password}})).status,200);
  }finally{await stack?.close();rmSync(root,{recursive:true,force:true});}
});
