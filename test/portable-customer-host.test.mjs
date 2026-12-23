import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,chmodSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {fileURLToPath} from "node:url";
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

test("owned-server service template preserves non-root loopback and fail-closed startup policy",()=>{
  const unit=readFileSync(new URL("../deploy/portable/systemd/otya-customer-rehearsal.service",import.meta.url),"utf8");
  const config=JSON.parse(readFileSync(new URL("../deploy/portable/systemd/customer-host.example.json",import.meta.url),"utf8"));
  for(const line of ["User=otya-rehearsal","Group=otya-rehearsal","Restart=no","NoNewPrivileges=yes","UMask=0077","ProtectSystem=strict","IPAddressDeny=any","IPAddressAllow=localhost","ReadWritePaths="+config.directory+" "+config.witnessDirectory])assert.ok(unit.split("\n").includes(line),line);
  assert.doesNotMatch(unit,/^\[Install\]|^ExecStartPost=|^Restart=always/m);
  assert.equal(Object.keys(config.keyFiles).length,4);
  assert.equal(new Set(Object.values(config.keyFiles)).size,4);
});
test("real private launcher shuts down on SIGTERM, releases witness and restarts the same selected site",async()=>{
  const root=mkdtempSync(join(tmpdir(),"otya-host-process-")),directory=join(root,"customer"),witnessDirectory=join(root,"witness"),configFile=join(root,"host.json");
  for(const d of [directory,witnessDirectory])mkdirSync(d,{mode:0o700});
  const keyFiles=Object.fromEntries(["jwt","identity","mail","records"].map(name=>{const path=join(root,name);writeFileSync(path,randomBytes(32).toString("hex"),{mode:0o600});return [name,path];}));
  writeFileSync(configFile,JSON.stringify({directory,witnessDirectory,port:0,keyFiles}),{mode:0o600});
  let child;
  async function start(){
    child=spawn(process.execPath,[fileURLToPath(new URL("../scripts/portable-customer-host.mjs",import.meta.url)),configFile],{stdio:["ignore","pipe","ignore"],shell:false});
    const started=await new Promise((resolve,reject)=>{
      let output="";
      const timer=setTimeout(()=>reject(new Error("Launcher startup timed out")),10000);
      child.once("error",e=>{clearTimeout(timer);reject(e);});
      child.once("exit",()=>{clearTimeout(timer);reject(new Error("Launcher exited"));});
      child.stdout.on("data",data=>{output+=data.toString();if(output.length>4096){clearTimeout(timer);reject(new Error("Unexpected launcher output"));}else if(output.includes("\n")){clearTimeout(timer);try{resolve(JSON.parse(output.split("\n")[0]));}catch(e){reject(e);}}});
    });
    assert.equal(started.mode,"synthetic-rehearsal");assert.equal(new URL(started.origin).hostname,"127.0.0.1");return started;
  }
  async function stop(){
    const exited=once(child,"exit",{signal:AbortSignal.timeout(10000)});child.kill("SIGTERM");
    assert.deepEqual(await exited,[0,null]);child=null;
  }
  try{const first=await start();await stop();const second=await start();assert.equal(second.siteId,first.siteId);await stop();}
  finally{if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,"exit");child.kill("SIGKILL");await exited;}rmSync(root,{recursive:true,force:true});}
});
