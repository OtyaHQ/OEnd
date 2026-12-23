import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {randomBytes} from "node:crypto";
import {openPrivateRecords} from "../src/portable/private-records.mjs";
test("owned encrypted objects and in-app notices survive reboot without cross-account access",()=>{
  const directory=mkdtempSync(join(tmpdir(),"otya-records-")),key=randomBytes(32).toString("hex");
  let records;
  try{
    records=openPrivateRecords(directory,{key});
    const data=Buffer.from("synthetic private document");
    assert.equal(records.putObject("owner-one","doc",data),"doc");
    assert.equal(records.putObject("owner-one","doc",data),"doc");
    assert.throws(()=>records.putObject("owner-one","doc",Buffer.from("other")),/conflict/);
    assert.equal(records.getObject("owner-two","doc"),null);
    assert.throws(()=>records.putObject("owner-one","../doc",data),/scope/);
    records.publishNotice("owner-one","msg","synthetic private notification");
    assert.equal(records.markRead("owner-two","msg"),false);
    assert.deepEqual(records.listNotices("owner-two"),[]);
    assert.equal(records.markRead("owner-one","msg"),true);
    records.close();records=null;
    assert.throws(()=>openPrivateRecords(directory,{key:randomBytes(32).toString("hex")}),/Incorrect/);
    const file=readFileSync(join(directory,"otya-records.sqlite"));
    for(const value of [data,"synthetic private notification","owner-one"])assert.equal(file.includes(value),false);
    records=openPrivateRecords(directory,{key});
    assert.deepEqual(records.getObject("owner-one","doc"),data);
    assert.deepEqual(records.listNotices("owner-one"),[{id:"msg",text:"synthetic private notification",read:true}]);
    assert.deepEqual(records.listNotices("owner-one",{after:"msg"}),[]);
    records.close();records=null;
    const tamper=new DatabaseSync(join(directory,"otya-records.sqlite"));
    try{tamper.exec("UPDATE records SET tag=substr(tag,1,12) WHERE kind='object'");}finally{tamper.close();}
    records=openPrivateRecords(directory,{key});
    assert.throws(()=>records.getObject("owner-one","doc"),/authentication tag length/i);
  }finally{records?.close();rmSync(directory,{recursive:true,force:true});}
});

test("object quotas are owner scoped, durable and preserve exact retries",()=>{
  const directory=mkdtempSync(join(tmpdir(),"otya-record-quota-")),key=randomBytes(32).toString("hex");
  let records;
  try{
    records=openPrivateRecords(directory,{key});
    const megabyte=Buffer.alloc(1024*1024,23);
    for(let i=0;i<8;i++)records.putObject("owner-one","large-"+i,megabyte);
    assert.throws(()=>records.putObject("owner-one","extra",Buffer.from("x")),/quota/);
    assert.equal(records.putObject("owner-one","large-0",megabyte),"large-0");
    assert.equal(records.putObject("owner-two","extra",Buffer.from("x")),"extra");
    records.close();records=openPrivateRecords(directory,{key});
    assert.throws(()=>records.putObject("owner-one","extra",Buffer.from("x")),/quota/);
    assert.equal(records.deleteObject("owner-one","large-0"),true);
    assert.equal(records.putObject("owner-one","extra",Buffer.from("x")),"extra");
    assert.throws(()=>records.putObject("owner-one","large-0",megabyte),/conflict/);
    for(let i=0;i<512;i++)records.putObject("owner-three","record-"+i,Buffer.alloc(0));
    assert.throws(()=>records.putObject("owner-three","extra",Buffer.alloc(0)),/quota/);
  }finally{records?.close();rmSync(directory,{recursive:true,force:true});}
});
