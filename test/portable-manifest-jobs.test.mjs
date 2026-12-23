import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {openManifestJobs} from "../src/portable/manifest-jobs.mjs";
import {openLocalManifestBucket} from "../src/portable/local-manifest-bucket.mjs";
test("local manifest jobs persist across restart, fence stale leases, and finish actual manifest writes idempotently",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"otya-jobs-"));let at=1000,queue,bucket;
  const opts={now:()=>at,leaseMs:10,retryMs:1};
  const payload={key:"backup/synthetic.json",manifest:{synthetic:true,restoreCertified:false}};
  try{
    queue=openManifestJobs(dir,opts);bucket=openLocalManifestBucket(dir);
    queue.enqueue("synthetic-job",payload);
    const old=queue.claim();assert.ok(old);queue.close();queue=openManifestJobs(dir,opts);
    assert.equal(queue.claim(),null);at+=11;
    assert.equal(queue.finish(old,true),false);
    const done=await queue.runOne(bucket);assert.equal(done.outcome,"verified");assert.equal(done.recorded,true);
    assert.equal(queue.status("synthetic-job").state,"done");
    assert.equal(queue.enqueue("synthetic-job",payload).state,"done");
    assert.throws(()=>queue.enqueue("synthetic-job",{...payload,manifest:{other:true}}),/conflict/);
    assert.equal(await queue.runOne(bucket),null);
    assert.equal(await (await bucket.get(payload.key)).text(),JSON.stringify(payload.manifest));
  }finally{queue?.close();bucket?.close();rmSync(dir,{recursive:true,force:true});}
});
test("failed manifest jobs retry with a bounded attempt count and become dead-lettered",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"otya-job-fail-"));let at=1000,queue;
  try{
    queue=openManifestJobs(dir,{now:()=>at,leaseMs:10,retryMs:1});
    queue.enqueue("synthetic-failed",{key:"backup/failed.json",manifest:{synthetic:true}});
    for(let i=0;i<3;i++){assert.equal((await queue.runOne({})).outcome,"retry_or_dead");at+=2;}
    assert.deepEqual(queue.status("synthetic-failed"),{id:"synthetic-failed",state:"dead",attempts:3});
    assert.equal(await queue.runOne({}),null);
  }finally{queue?.close();rmSync(dir,{recursive:true,force:true});}
});
