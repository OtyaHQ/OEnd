import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,rmSync,readFileSync} from "node:fs";
import {EventEmitter} from "node:events";
import {Writable} from "node:stream";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {DatabaseSync} from "node:sqlite";
import {randomBytes} from "node:crypto";
import {openMailOutbox,createSendmailSubmitter} from "../src/portable/mail-outbox.mjs";
import {createSyntheticOidRuntime} from "../auth-worker/portable/runtime.mjs";
import {createOidLoopback} from "../src/portable/oend-gateway.mjs";

const key=()=>randomBytes(32).toString("hex");
const example={from:"Otya <noreply@otya.site>",to:["synthetic-client@local.invalid"],subject:"Test notice",text:"synthetic private message",idempotencyKey:"test-message"};
test("encrypted durable local email queue deduplicates and never delivers synthetic messages",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"otya-mail-"));const secret=key();let box,now=1000;
  try{
    box=openMailOutbox(dir,{key:secret,now:()=>now});
    const first=await box.transport.send(example);
    assert.equal(await box.transport.send(example),first);
    await assert.rejects(box.transport.send({...example,text:"changed"}),/conflict/);
    await assert.rejects(box.transport.send({...example,to:["real@example.org"]}),/Invalid/);
    await assert.rejects(box.submitOne(async()=>true),/never be delivered/);
    box.close();box=null;
    assert.throws(()=>openMailOutbox(dir,{key:secret,syntheticOnly:false}),/mode cannot change/);
    assert.throws(()=>openMailOutbox(dir,{key:key()}),/Incorrect mail key/);
    box=openMailOutbox(dir,{key:secret,now:()=>now});
    assert.equal(box.syntheticInbox()[0].text,example.text);
    assert.equal(readFileSync(join(dir,"otya-mail.sqlite")).includes(Buffer.from(example.text)),false);
    box.close();box=null;
    const tamper=new DatabaseSync(join(dir,"otya-mail.sqlite"));
    try{tamper.exec("UPDATE portable_mail SET tag=substr(tag,1,12)");}finally{tamper.close();}
    box=openMailOutbox(dir,{key:secret,now:()=>now});
    assert.throws(()=>box.syntheticInbox(),/authentication tag length/i);
    now+=300001;assert.equal(box.syntheticInbox().length,0);assert.equal(box.purgeExpiredPayloads(),1);
  }finally{box?.close();rmSync(dir,{recursive:true,force:true});}
});
test("actual OID registration, verification, email-code sign-in and password reset use the independent encrypted inbox",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"otya-registration-")),identity=join(dir,"identity"),mail=join(dir,"mail");mkdirSync(identity,{mode:0o700});mkdirSync(mail,{mode:0o700});
  const jwtKey=key(),encryptionKey=key(),mailKey=key();let runtime,host,box,origin;
  const email="synthetic-new@local.invalid",password="synthetic-password-001",updated="synthetic-password-002";
  const start=async()=>{box=openMailOutbox(mail,{key:mailKey});runtime=await createSyntheticOidRuntime({directory:identity,jwtKey,encryptionKey,mailTransport:box.transport});host=createOidLoopback(runtime);origin=await host.listen();};
  const stop=async()=>{await host?.close();await runtime?.close();box?.close();host=runtime=box=null;};
  const post=(path,body,token)=>fetch(origin+path,{method:"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});
  const code=subject=>{const item=box.syntheticInbox().find(m=>m.subject===subject);assert.ok(item);return item.text.match(/\b[A-Z][0-9]{4}\b/)[0];};
  try{
    await start();
    assert.equal((await post("/auth/register",{email:"actual@example.org",password})).status,400);
    const {TERMS_VERSION,PRIVACY_VERSION}=await import("../auth-worker/src/consent.ts");
    const registered=await post("/auth/register",{email,password,terms_accepted:true,privacy_accepted:true,terms_version:TERMS_VERSION,privacy_version:PRIVACY_VERSION});
    assert.equal(registered.status,201,await registered.clone().text());const session=await registered.json();
    const confirmation=code("Your Otya verification code");
    assert.equal((await post("/auth/verify-email",{otp:confirmation},session.access_token)).status,200);
    assert.equal((await post("/auth/verify-email",{otp:confirmation},session.access_token)).status,401);
    await stop();await start();
    assert.equal((await post("/auth/login/otp/request",{email})).status,202);
    const signInCode=code("Your Otya sign-in code");
    const logged=await post("/auth/login/otp/verify",{email,code:signInCode});
    assert.equal(logged.status,200,await logged.clone().text());const loggedSession=await logged.json();
    assert.equal((await post("/auth/login/otp/verify",{email,code:signInCode})).status,401);
    assert.equal((await post("/auth/forgot-password",{email})).status,200);
    const reset=code("Your Otya password reset code");
    assert.equal((await post("/auth/reset-password",{email,otp:reset,new_password:updated})).status,200);
    assert.equal((await post("/auth/reset-password",{email,otp:reset,new_password:password})).status,401);
    assert.equal((await post("/auth/refresh",{refresh_token:loggedSession.refresh_token})).status,401);
    assert.equal((await post("/auth/login",{identifier:email,password})).status,401);
    assert.equal((await post("/auth/login",{identifier:email,password:updated})).status,200);
  }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});
test("owned relay submission is single attempt, ambiguity is terminal, and local MTA contract is tested using a fake process",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"otya-mail-relay-"));let box;
  try{
    box=openMailOutbox(dir,{key:key(),syntheticOnly:false});
    const id=await box.transport.send({...example,to:["synthetic-relay@local.invalid"]});
    let count=0;const result=await box.submitOne(async()=>{count++;throw new Error("ambiguous");});
    assert.deepEqual(result,{id,state:"unknown"});
    assert.equal(await box.submitOne(async()=>{count++;return true;}),null);assert.equal(count,1);
    await assert.rejects(box.transport.send({...example,to:["synthetic-relay@local.invalid"]}),/uncertain/);
    let received="";
    const submit=createSendmailSubmitter({start(command,args,options){
      assert.equal(command,"/usr/sbin/sendmail");
      assert.deepEqual(args,["-i","-t","-f","noreply@otya.site"]);
      assert.equal(options.shell,false);
      const child=new EventEmitter();
      child.kill=()=>{};
      child.stdin=new Writable({write(chunk,_encoding,callback){received+=chunk.toString();callback();}});
      child.stdin.on("finish",()=>child.emit("close",0));
      return child;
    }});
    assert.equal(await submit(example),true);
    assert.match(received,/To: synthetic-client@local.invalid/);
    assert.match(received,/Content-Transfer-Encoding: base64/);
    await assert.rejects(submit({...example,subject:"x\nBcc: other@example.org"}),/Invalid/);
  }finally{box?.close();rmSync(dir,{recursive:true,force:true});}
});

test("real OID internal business and support mail routes use the owned transport without Resend",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"otya-business-mail-"));let box;
  try{
    const {loadIdentityWorker}=await import("../auth-worker/portable/load-worker.mjs");
    const worker=await loadIdentityWorker();
    box=openMailOutbox(dir,{key:key()});
    const serviceToken=key(),ownerToken=key();
    const env={
      AUTH_KV:{async get(){return null;},async put(){},async delete(){}},
      AUTH_DB:{prepare(sql){assert.match(sql,/SELECT email,name,is_verified FROM users WHERE id =/);return {bind(id){assert.equal(id,"synthetic-staff");return {async first(){return {email:"synthetic-staff@local.invalid",name:"Test Staff",is_verified:1};}};}};}},
      AUTH_JWT_SECRET:key(),OTYA_EMAIL_TRANSPORT:box.transport, OPOINT_INVITE_SERVICE_TOKEN:serviceToken,
      OTYA_O_MAIL_SERVICE_TOKEN:ownerToken,ADMIN_EMAILS:"synthetic-admin@local.invalid,synthetic-owner@local.invalid"
    };
    const post=(path,body,service="opoint",token=serviceToken,settings=env)=>worker.fetch(new Request("https://oid.internal"+path,{method:"POST",headers:{"content-type":"application/json","x-otya-service":service,"x-otya-service-token":token},body:JSON.stringify(body)}),settings);
    const invitation={invitationId:"fixture",email:"synthetic-invite@local.invalid",role:"CASHIER",token:key(),expiresAt:new Date(Date.now()+3600000).toISOString()};
    const invite="/internal/notifications/opoint/staff-invitation";
    // The exact canonical invitation path is imported by production code.
    const {isOpointStaffInvitationPath}=await import("../auth-worker/src/opoint-staff-invitation.ts");
    assert.equal(isOpointStaffInvitationPath(invite),true);
    assert.equal((await post(invite,invitation,"opoint","bad")).status,403);
    assert.equal((await post(invite,invitation)).status,202);
    assert.equal((await post(invite,invitation)).status,202);
    const event={identitySubject:"synthetic-staff",eventKey:"event-fixture",eventType:"MEMBERSHIP_ACTIVATED",role:"CASHIER",status:"ACTIVE",companyName:"Synthetic Company",email:"synthetic-untrusted@local.invalid"};
    assert.equal((await post("/internal/notifications/opoint/account-event",event)).status,202);
    const report={subject:"Synthetic report",text:"Synthetic operations report",idempotencyKey:"fixture-report"};
    assert.equal((await post("/internal/notifications/o/ops-report",report,"o",ownerToken)).status,202);
    const reply={to:"synthetic-support@local.invalid",subject:"Synthetic reply",text:"Synthetic support response",messageId:"<fixture@local.invalid>",idempotencyKey:"fixture-reply"};
    assert.equal((await post("/internal/notifications/o/support-reply",reply,"o",ownerToken)).status,202);
    assert.equal((await post("/internal/notifications/o/support-reply",{...reply,messageId:"<bad>\nBcc: injected@local.invalid>"},"o",ownerToken)).status,400);
    const inbox=box.syntheticInbox();
    assert.equal(inbox.length,4);
    assert.deepEqual(inbox.find(x=>x.subject.includes("membership update")).to,["synthetic-staff@local.invalid"]);
    assert.deepEqual(inbox.find(x=>x.subject===report.subject).to,["synthetic-admin@local.invalid","synthetic-owner@local.invalid"]);
    assert.deepEqual(inbox.find(x=>x.subject===reply.subject).headers,{"In-Reply-To":reply.messageId,References:reply.messageId});
    // A configured transport failure must never try the hosted provider.
    const failing={...env,RESEND_API_KEY:"fixture-not-a-real-key",OTYA_EMAIL_TRANSPORT:{async send(){throw new Error("ambiguous");}}};
    const oldFetch=globalThis.fetch;let externalCalls=0;
    try{globalThis.fetch=async()=>{externalCalls++;throw new Error("Unexpected external call");};assert.equal((await post("/internal/notifications/o/ops-report",report,"o",ownerToken,failing)).status,502);assert.equal(externalCalls,0);}
    finally{globalThis.fetch=oldFetch;}
  }finally{box?.close();rmSync(dir,{recursive:true,force:true});}
});

test("local MTA accepts only fixed sender, bounded recipients and exact safe reply headers",async()=>{
  const sent=[];
  const submit=createSendmailSubmitter({start(command,args,options){
    assert.equal(command,"/usr/sbin/sendmail");assert.equal(options.shell,false);
    const child=new EventEmitter();let message="";
    child.kill=()=>{};child.stdin=new Writable({write(chunk,_encoding,callback){message+=chunk.toString();callback();}});
    child.stdin.on("finish",()=>{sent.push({args,message});child.emit("close",0);});return child;
  }});
  const multi={...example,to:["synthetic-first@local.invalid","synthetic-second@local.invalid"]};
  assert.equal(await submit(multi),true);
  assert.match(sent[0].message,/To: synthetic-first@local.invalid,\n synthetic-second@local.invalid/);
  const reply={...example,from:"Otya Support <support@otya.site>",headers:{"In-Reply-To":"<fixture@local.invalid>",References:"<fixture@local.invalid>"}};
  assert.equal(await submit(reply),true);
  assert.deepEqual(sent[1].args,["-i","-t","-f","support@otya.site"]);
  assert.match(sent[1].message,/In-Reply-To: <fixture@local.invalid>\nReferences: <fixture@local.invalid>/);
  await assert.rejects(submit({...reply,headers:{...reply.headers,Bcc:"injected@local.invalid"}}),/Invalid/);
  await assert.rejects(submit({...reply,headers:{"In-Reply-To":"<x\0y>",References:"<x\0y>"}}),/Invalid/);
  await assert.rejects(submit({...multi,to:Array.from({length:11},(_,i)=>"synthetic-"+i+"@local.invalid")}),/Invalid/);
  assert.equal(sent.length,2);
});
