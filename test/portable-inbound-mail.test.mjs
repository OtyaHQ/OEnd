import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {runPortableOperator} from "../scripts/portable-customer-operator.mjs";
import {openMailOutbox} from "../src/portable/mail-outbox.mjs";
test("owned mail accepts an explicit bounded support envelope, deduplicates and retains encrypted bytes after restart",()=>{
  const directory=mkdtempSync(join(tmpdir(),"otya-inbound-")),key=randomBytes(32).toString("hex");
  let box;
  try{
    box=openMailOutbox(directory,{key});
    const raw=Buffer.from("From: spoofed@example.invalid\r\nTo: someone-else@example.invalid\r\nSubject: Synthetic private mail\r\n\r\nUntrusted message content");
    const envelope={envelopeFrom:"synthetic-sender@local.invalid",envelopeTo:"support@otya.site",raw};
    const accepted=box.acceptInbound(envelope);
    assert.equal(accepted.duplicate,false);
    assert.deepEqual(box.acceptInbound(envelope),{id:accepted.id,duplicate:true});
    for(const invalid of [{envelopeTo:"noreply@otya.site"},{envelopeFrom:"external@example.invalid"},{raw:Buffer.alloc(32769)}])assert.throws(()=>box.acceptInbound({...envelope,...invalid}),/Invalid inbound/);
    assert.equal(box.syntheticInbox().length,0); // no automatic replies or OTP
    box.close();box=null;
    const database=readFileSync(join(directory,"otya-mail.sqlite"));
    assert.equal(database.includes(raw),false);
    assert.equal(database.includes(Buffer.from(envelope.envelopeFrom)),false);
    box=openMailOutbox(directory,{key});
    const result=box.readInbound(accepted.id);assert.deepEqual(result.raw,raw);
    assert.equal(result.envelopeTo,"support@otya.site");
    assert.equal(result.envelopeFrom,envelope.envelopeFrom);
  }finally{box?.close();rmSync(directory,{recursive:true,force:true});}
});

test("local operator mail handoff requires explicit confirmation and a private canonical message file",async()=>{
  const directory=mkdtempSync(join(tmpdir(),"otya-inbound-relay-")),key=randomBytes(32).toString("hex");
  let box;
  try{
    box=openMailOutbox(directory,{key,syntheticOnly:false});box.close();box=null;
    const keyFile=join(directory,"key"),messageFile=join(directory,"message"),config=join(directory,"config");
    const raw=Buffer.from("Subject: synthetic operator fixture\r\n\r\nBody");
    writeFileSync(keyFile,key,{mode:0o600});writeFileSync(messageFile,raw.toString("base64"),{mode:0o600});
    writeFileSync(config,JSON.stringify({directory,keyFile,messageFile,envelopeFrom:"sender@example.invalid",envelopeTo:"support@otya.site"}),{mode:0o600});
    await assert.rejects(runPortableOperator("mail-ingest",config),/confirmation/);
    const accepted=await runPortableOperator("mail-ingest",config,{confirmLocalMta:true});
    assert.equal(accepted.duplicate,false);
    assert.deepEqual(await runPortableOperator("mail-ingest",config,{confirmLocalMta:true}),{id:accepted.id,duplicate:true});
    box=openMailOutbox(directory,{key,syntheticOnly:false});
    assert.deepEqual(box.readInbound(accepted.id).raw,raw);
  }finally{box?.close();rmSync(directory,{recursive:true,force:true});}
});
