// Independent, encrypted local durable email acceptance store. An operator
// owns the volume and key; no automatic cross-provider fallback or retry of
// an ambiguous submission. Not a production MTA or proof of delivery.
import { DatabaseSync } from "node:sqlite";
import { createCipheriv,createDecipheriv,createHmac,randomBytes,randomUUID } from "node:crypto";
import { openSync,closeSync,statSync,realpathSync,existsSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
const address=/^[A-Za-z0-9.!_+%-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const synthetic=/^synthetic-[a-z0-9-]+@local\.invalid$/;
const singleLine=value=>typeof value==="string"&&value.length>0&&!/[\r\n\0]/.test(value);
const maxAge=5*60*1000;
const messageId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function validate(email,syntheticOnly){
  if(!singleLine(email.from)||!["Otya <noreply@otya.site>","Otya Support <support@otya.site>"].includes(email.from)||!singleLine(email.subject)||email.subject.length>200||
     !Array.isArray(email.to)||email.to.length<1||email.to.length>10||new Set(email.to).size!==email.to.length||email.to.some(value=>typeof value!=="string"||!address.test(value)||value.length>254||(syntheticOnly&&!synthetic.test(value)))||typeof email.text!=="string"||Buffer.byteLength(email.text)>32768||
     !singleLine(email.idempotencyKey)||email.idempotencyKey.length>256)throw new Error("Invalid transactional email");
  if(email.replyTo!==undefined&&(!singleLine(email.replyTo)||!address.test(email.replyTo)))throw new Error("Invalid reply-to");
  let headers;
  if(email.headers!==undefined){
    const h=email.headers;
    if(!h||typeof h!=="object"||Object.keys(h).length!==2||typeof h["In-Reply-To"]!=="string"||!/^<[^<>\s\x00-\x1f\x7f]{1,480}>$/.test(h["In-Reply-To"])||h.References!==h["In-Reply-To"]||email.from!=="Otya Support <support@otya.site>"||email.to.length!==1)throw new Error("Invalid reply headers");
    headers={"In-Reply-To":h["In-Reply-To"],References:h.References};
  }
  if(email.from==="Otya Support <support@otya.site>"&&!headers)throw new Error("Support reply headers required");
  return {from:email.from,to:email.to,subject:email.subject,text:email.text,replyTo:email.replyTo??"support@otya.site",...(headers?{headers}:{})};
}
export function openMailOutbox(directory,{key,syntheticOnly=true,now=Date.now}={}){
  if(typeof key!=="string"||! /^(?:[a-f0-9]{64})$/.test(key))throw new Error("A separate 32-byte email outbox key is required");
  const secret=Buffer.from(key,"hex"),root=realpathSync(directory),info=statSync(root);
  if(!info.isDirectory()||info.uid!==process.getuid()||(info.mode&0o077))throw new Error("Private operator-owned mail directory required");
  const file=join(root,"otya-mail.sqlite");
  if(existsSync(file)){
    const s=statSync(file);if(realpathSync(file)!==file||!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077))throw new Error("Unsafe mail database");
  }else closeSync(openSync(file,"wx",0o600));
  const db=new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS portable_mail(id TEXT PRIMARY KEY,idem TEXT UNIQUE NOT NULL,digest TEXT NOT NULL,iv BLOB NOT NULL,tag BLOB NOT NULL,payload BLOB NOT NULL,state TEXT NOT NULL CHECK(state IN ('queued','submitting','accepted','unknown','expired')),expires INTEGER NOT NULL)");
  try {
    db.exec("CREATE TABLE IF NOT EXISTS portable_mail_mode (id INTEGER PRIMARY KEY CHECK(id=1),mode TEXT NOT NULL,key_check TEXT NOT NULL)");
    const check=createHmac("sha256",secret).update("otya-mail-key-v1").digest("hex");
    db.prepare("INSERT OR IGNORE INTO portable_mail_mode VALUES(1,?,?)").run(syntheticOnly?"synthetic":"relay",check);
    const configuration=db.prepare("SELECT mode,key_check FROM portable_mail_mode WHERE id=1").get();
    if(configuration.key_check!==check)throw new Error("Incorrect mail key");
    if(configuration.mode!==(syntheticOnly?"synthetic":"relay"))throw new Error("Mail mode cannot change");
    db.exec("CREATE TABLE IF NOT EXISTS portable_inbound (id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, iv BLOB NOT NULL, tag BLOB NOT NULL, payload BLOB NOT NULL, received INTEGER NOT NULL)");
    db.exec("CREATE TABLE IF NOT EXISTS portable_mail_delivery (id TEXT PRIMARY KEY REFERENCES portable_mail(id), outcome TEXT NOT NULL CHECK(outcome IN ('deferred','delivered','bounced')), recorded INTEGER NOT NULL)");
  }catch(e){db.close();throw e;}
  const keyed=(purpose,value)=>createHmac("sha256",secret).update(purpose+"\0"+value).digest("hex");
  function decrypt(row){
    const d=createDecipheriv("aes-256-gcm",secret,row.iv,{authTagLength:16});d.setAAD(Buffer.from(row.id));d.setAuthTag(row.tag);
    return JSON.parse(Buffer.concat([d.update(row.payload),d.final()]).toString("utf8"));
  }
  const transport=Object.freeze({
    async send(email){
      const payload=JSON.stringify(validate(email,syntheticOnly)),idem=keyed("idempotency",email.idempotencyKey),digest=keyed("payload",payload);
      const id=randomUUID(),iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",secret,iv,{authTagLength:16});cipher.setAAD(Buffer.from(id));
      const encrypted=Buffer.concat([cipher.update(payload,"utf8"),cipher.final()]);
      db.prepare("INSERT OR IGNORE INTO portable_mail VALUES(?,?,?,?,?,?,'queued',?)").run(id,idem,digest,iv,cipher.getAuthTag(),encrypted,now()+maxAge);
      const row=db.prepare("SELECT id,digest,state,expires FROM portable_mail WHERE idem=?").get(idem);
      if(row.digest!==digest)throw new Error("Email idempotency conflict");
      if(row.state==="unknown"||row.state==="submitting"||row.state==="expired"||(row.state==="queued"&&row.expires<=now()))throw new Error("Email acceptance uncertain or expired");
      return row.id;
    }
  });
  return Object.freeze({
    transport,
    // Trusted local MTA envelope only. Raw headers never select the recipient,
    // authenticate a person, trigger OTP, or execute an automatic reply.
    acceptInbound({envelopeFrom,envelopeTo,raw}){
      if(typeof envelopeFrom!=="string"||envelopeFrom.length>254||!address.test(envelopeFrom)||
        (syntheticOnly&&!synthetic.test(envelopeFrom))||envelopeTo!=="support@otya.site"||
        !Buffer.isBuffer(raw)||raw.length<1||raw.length>32768)throw new Error("Invalid inbound envelope");
      const serialized=JSON.stringify({envelopeFrom,envelopeTo,raw:raw.toString("base64")});
      const digest=keyed("inbound-payload",serialized);
      db.exec("BEGIN IMMEDIATE");
      try{
        const existing=db.prepare("SELECT id FROM portable_inbound WHERE digest=?").get(digest);
        if(existing){db.exec("COMMIT");return {id:existing.id,duplicate:true};}
        const usage=db.prepare("SELECT count(*) AS n,coalesce(sum(length(payload)),0) AS bytes FROM portable_inbound").get();
        if(usage.n>=512||usage.bytes+Buffer.byteLength(serialized)>8*1024*1024)throw new Error("Inbound mail quota exceeded");
        const id=randomUUID(),iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",secret,iv,{authTagLength:16});
        cipher.setAAD(Buffer.from("inbound:"+id));
        const payload=Buffer.concat([cipher.update(serialized,"utf8"),cipher.final()]);
        db.prepare("INSERT INTO portable_inbound VALUES(?,?,?,?,?,?)").run(id,digest,iv,cipher.getAuthTag(),payload,now());
        db.exec("COMMIT");return {id,duplicate:false};
      }catch(e){db.exec("ROLLBACK");throw e;}
    },
    // Private operator process only; no automatic parsing, HTML rendering,
    // remote content loading, account linking or inbound public HTTP endpoint.
    readInbound(id){
      if(typeof id!=="string"||!messageId.test(id))throw new Error("Invalid inbound identifier");
      const row=db.prepare("SELECT * FROM portable_inbound WHERE id=?").get(id);
      if(!row)return null;
      const d=createDecipheriv("aes-256-gcm",secret,row.iv,{authTagLength:16});
      d.setAAD(Buffer.from("inbound:"+id));d.setAuthTag(row.tag);
      const value=JSON.parse(Buffer.concat([d.update(row.payload),d.final()]).toString("utf8"));
      return {id,received:row.received,envelopeFrom:value.envelopeFrom,envelopeTo:value.envelopeTo,raw:Buffer.from(value.raw,"base64")};
    },
    // Test-only inbox; no public endpoint and no plaintext on disk.
    syntheticInbox(){if(!syntheticOnly)throw new Error("Synthetic inbox disabled");return db.prepare("SELECT * FROM portable_mail WHERE state='queued' AND expires>? ORDER BY rowid").all(now()).map(row=>({id:row.id,...decrypt(row)}));},
    async submitOne(submitter){
      if(syntheticOnly)throw new Error("Synthetic email can never be delivered");
      db.exec("BEGIN IMMEDIATE");
      let row;
      try {
        db.prepare("UPDATE portable_mail SET state='expired',payload=x'',iv=x'',tag=x'' WHERE state='queued' AND expires<=?").run(now());
        row=db.prepare("SELECT * FROM portable_mail WHERE state='queued' AND expires>? ORDER BY rowid LIMIT 1").get(now());
        if(row)db.prepare("UPDATE portable_mail SET state='submitting' WHERE id=?").run(row.id);
        db.exec("COMMIT");
      }catch(e){try{db.exec("ROLLBACK");}catch{}throw e;}
      if(!row)return null;
      let accepted=false;
      try{accepted=(await submitter(decrypt(row),row.id))===true;}catch{ /* ambiguous: no resend */ }
      const state=accepted?"accepted":"unknown";
      db.prepare("UPDATE portable_mail SET state=?,payload=x'',iv=x'',tag=x'' WHERE id=? AND state='submitting'").run(state,row.id);
      return {id:row.id,state};
    },
    // Trusted local MTA operator only. No public endpoint, raw event payload,
    // address or provider-specific log line is retained. Local acceptance is
    // distinct from an independently observed terminal delivery outcome.
    recordDelivery(id,outcome){
      if(syntheticOnly)throw new Error("Synthetic email cannot have delivery reports");
      if(typeof id!=="string"||!messageId.test(id)||!["deferred","delivered","bounced"].includes(outcome))throw new Error("Invalid delivery report");
      db.exec("BEGIN IMMEDIATE");
      try{
        const row=db.prepare("SELECT state FROM portable_mail WHERE id=?").get(id);
        if(!row||!["accepted","unknown"].includes(row.state))throw new Error("Message not submitted");
        const previous=db.prepare("SELECT outcome FROM portable_mail_delivery WHERE id=?").get(id);
        if(previous&&previous.outcome!=="deferred"&&previous.outcome!==outcome)throw new Error("Conflicting terminal delivery report");
        if(previous?.outcome!==outcome)db.prepare("INSERT INTO portable_mail_delivery(id,outcome,recorded) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET outcome=excluded.outcome,recorded=excluded.recorded").run(id,outcome,now());
        db.exec("COMMIT");
        return {id,outcome};
      }catch(e){try{db.exec("ROLLBACK");}catch{}throw e;}
    },
    deliveryReport(id){
      if(syntheticOnly||typeof id!=="string"||!messageId.test(id))throw new Error("Invalid delivery lookup");
      const result=db.prepare("SELECT outcome,recorded FROM portable_mail_delivery WHERE id=?").get(id);
      return result?{outcome:result.outcome,recorded:result.recorded}:null;
    },
    summary(){
      if(syntheticOnly)throw new Error("Relay summary unavailable for synthetic mail");
      const states={queued:0,submitting:0,accepted:0,unknown:0,expired:0};
      for(const row of db.prepare("SELECT state,count(*) AS total FROM portable_mail GROUP BY state").all())states[row.state]=row.total;
      const delivery={deferred:0,delivered:0,bounced:0};
      for(const row of db.prepare("SELECT outcome,count(*) AS total FROM portable_mail_delivery GROUP BY outcome").all())delivery[row.outcome]=row.total;
      return {states,delivery};
    },
    // Explicit operator reconciliation only. Never transitions back to queued.
    markInterruptedUnknown(){return Number(db.prepare("UPDATE portable_mail SET state='unknown',payload=x'',iv=x'',tag=x'' WHERE state='submitting'").run().changes);},
    purgeExpiredPayloads(){return Number(db.prepare("UPDATE portable_mail SET state='expired',payload=x'',iv=x'',tag=x'' WHERE state='queued' AND expires<=?").run(now()).changes);},
    close(){db.close();}
  });
}

// Standard sendmail-compatible local MTA interface. No shell; no DNS, SMTP or
// credentials managed here. A successful exit is local MTA acceptance only.
// The operator must configure a trusted MTA, DNS authentication and TLS.
export function createSendmailSubmitter({start=spawn}={}){
  if(typeof start!=="function")throw new Error("Invalid local MTA process adapter");
  return async (email,id=randomUUID())=>{
    if(typeof id!=="string"||!messageId.test(id))throw new Error("Invalid local message ID");
    const v=validate({...email,idempotencyKey:"owned-mta-submission"},false);
    const body=v.text.replaceAll("\r\n","\n").replaceAll("\r","\n");
    const subject="=?UTF-8?B?"+Buffer.from(v.subject).toString("base64")+"?=";
    const message=["From: "+v.from,"To: "+v.to.join(",\n "),"Reply-To: "+v.replyTo,"Subject: "+subject,"Message-ID: <"+id+"@otya.site>",...(v.headers?["In-Reply-To: "+v.headers["In-Reply-To"],"References: "+v.headers.References]:[]),"MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",Buffer.from(body).toString("base64").match(/.{1,76}/g)?.join("\n")??""].join("\n")+"\n";
    return new Promise(resolve=>{
      let settled=false;
      const finish=ok=>{if(!settled){settled=true;clearTimeout(timer);resolve(ok);}};
      const child=start("/usr/sbin/sendmail",["-i","-t","-f",v.from==="Otya Support <support@otya.site>"?"support@otya.site":"noreply@otya.site"],{stdio:["pipe","ignore","ignore"],shell:false});
      const timer=setTimeout(()=>{child.kill("SIGKILL");finish(false);},10000);
      child.once("error",()=>finish(false));child.once("close",code=>finish(code===0));
      child.stdin.on("error",()=>finish(false));child.stdin.end(message);
    });
  };
}
