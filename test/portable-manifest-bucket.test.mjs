import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {DatabaseSync} from "node:sqlite";
import {openLocalManifestBucket} from "../src/portable/local-manifest-bucket.mjs";
import {writeVerifiedBackupManifest} from "../src/d1-backup-worker/manifest.mjs";
test("actual OBackup manifest writer uses a durable local bucket, verifies digest and refuses overwrite or corruption",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"otya-manifest-"));let bucket;
  try{
    bucket=openLocalManifestBucket(dir);
    const key="otya/identity/manifest.json",manifest={schemaVersion:1,restoreCertified:false,synthetic:true};
    const result=await writeVerifiedBackupManifest({bucket,key,manifest});
    assert.equal(result.etag,result.sha256);
    assert.equal(await bucket.get(key,{onlyIf:{etagMatches:"wrong"}}),null);
    await assert.rejects(writeVerifiedBackupManifest({bucket,key,manifest:{...manifest,synthetic:false}}),/conflict/);
    await assert.rejects(bucket.put("../escape.json","{}"),/Invalid/);
    bucket.close();bucket=openLocalManifestBucket(dir);
    assert.equal(await (await bucket.get(key)).text(),JSON.stringify(manifest));
    const db=new DatabaseSync(join(dir,"otya-manifests.sqlite"));
    try{db.prepare("UPDATE portable_manifest_objects SET body=? WHERE key=?").run(Buffer.from("tampered"),key);}finally{db.close();}
    await assert.rejects(bucket.head(key),/integrity/);
  }finally{bucket?.close();rmSync(dir,{recursive:true,force:true});}
});
