import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {openMailOutbox} from "../src/portable/mail-outbox.mjs";
import {drainOwnedMail,recordOwnedMailDelivery,inspectOwnedMail} from "../src/portable/mail-relay-operator.mjs";
const key=()=>randomBytes(32).toString("hex");
test("bounded local mail relay uses stable message ids, never resubmits ambiguity, and records trusted bounces",async()=>{
  const directory=mkdtempSync(join(tmpdir(),"otya-relay-")),secret=key();let outbox;
  try{
    outbox=openMailOutbox(directory,{key:secret,syntheticOnly:false});
    const message={from:"Otya <noreply@otya.site>",to:["example@local.invalid"],subject:"Synthetic relay test",text:"Synthetic local mail"};
    const first=await outbox.transport.send({...message,idempotencyKey:"test-one"}),second=await outbox.transport.send({...message,idempotencyKey:"test-two"});
    outbox.close();outbox=null;
    assert.equal(inspectOwnedMail({directory,key:secret}).states.queued,2);
    const ids=[];
    const submitter=async(_message,id)=>{ids.push(id);return id===first;};
    const start=await drainOwnedMail({directory,key:secret,submitter,limit:1});
    assert.equal(start.accepted,1);assert.equal(start.summary.states.queued,1);
    const next=await drainOwnedMail({directory,key:secret,submitter,limit:2});
    assert.equal(next.unknown,1);assert.equal(next.summary.states.unknown,1);
    assert.deepEqual(ids,[first,second]);
    assert.equal((await drainOwnedMail({directory,key:secret,submitter})).submitted,0);
    const report=outcome=>recordOwnedMailDelivery({directory,key:secret,id:first,outcome});
    assert.equal(report("deferred").outcome,"deferred");
    assert.equal(report("bounced").outcome,"bounced");
    assert.equal(report("bounced").outcome,"bounced");
    assert.throws(()=>report("delivered"),/Conflicting/);
    outbox=openMailOutbox(directory,{key:secret,syntheticOnly:false});
    assert.equal(outbox.deliveryReport(first).outcome,"bounced");
    assert.equal(outbox.summary().delivery.bounced,1);
    assert.equal(outbox.summary().states.accepted,1);
    assert.equal(outbox.deliveryReport(second),null);
  }finally{outbox?.close();rmSync(directory,{recursive:true,force:true});}
});
