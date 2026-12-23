// Durable local non-financial jobs for OBackup verified manifest writing.
// At-least-once delivery; the manifest bucket's immutable keys make repeats
// idempotent. Not a general payment queue or production scheduler.
import { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash } from "node:crypto";
import { openSync,closeSync,statSync,realpathSync,existsSync } from "node:fs";
import { join } from "node:path";
import { writeVerifiedBackupManifest } from "../d1-backup-worker/manifest.mjs";
const hash=value=>createHash("sha256").update(value).digest("hex");
const maxAttempts=3;
export function openManifestJobs(directory,{now=Date.now,leaseMs=30000,retryMs=1000}={}){
  if(!Number.isSafeInteger(leaseMs)||leaseMs<1||!Number.isSafeInteger(retryMs)||retryMs<0)throw new Error("Invalid job timing");
  const root=realpathSync(directory),st=statSync(root);
  if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o077))throw new Error("Private local directory required");
  const file=join(root,"otya-manifest-jobs.sqlite");
  if(existsSync(file)){
    const s=statSync(file);if(realpathSync(file)!==file||!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077))throw new Error("Unsafe job database");
  }else closeSync(openSync(file,"wx",0o600));
  const db=new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS portable_manifest_jobs(id TEXT PRIMARY KEY,payload TEXT NOT NULL,digest TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('ready','leased','done','dead')),attempts INTEGER NOT NULL,available INTEGER NOT NULL,lease TEXT,expires INTEGER,result TEXT)");
  const row=id=>db.prepare("SELECT * FROM portable_manifest_jobs WHERE id=?").get(id);
  const summary=r=>r?{id:r.id,state:r.state,attempts:r.attempts}:null;
  function enqueue(id,{key,manifest,customMetadata={}}){
    if(typeof id!=="string"||!/^[-A-Za-z0-9_]{8,96}$/.test(id))throw new Error("Invalid job id");
    if(typeof key!=="string"||!key.endsWith(".json")||!manifest||typeof manifest!=="object"||Array.isArray(manifest))throw new Error("Invalid manifest job");
    const payload=JSON.stringify({key,manifest,customMetadata});
    if(Buffer.byteLength(payload)>1048576)throw new Error("Job too large");
    const digest=hash(payload);
    db.prepare("INSERT OR IGNORE INTO portable_manifest_jobs(id,payload,digest,state,attempts,available) VALUES(?,?,?,'ready',0,?)").run(id,payload,digest,now());
    const r=row(id);if(r.digest!==digest)throw new Error("Job id conflict");
    return summary(r);
  }
  function claim(){
    const at=now(),token=randomUUID();
    db.exec("BEGIN IMMEDIATE");
    try{
      db.prepare("UPDATE portable_manifest_jobs SET state='dead',lease=NULL,expires=NULL WHERE state='leased' AND expires<=? AND attempts>=?").run(at,maxAttempts);
      const job=db.prepare("SELECT * FROM portable_manifest_jobs WHERE attempts<? AND ((state='ready' AND available<=?) OR (state='leased' AND expires<=?)) ORDER BY available,id LIMIT 1").get(maxAttempts,at,at);
      if(!job){db.exec("COMMIT");return null;}
      if(hash(job.payload)!==job.digest){db.prepare("UPDATE portable_manifest_jobs SET state='dead',lease=NULL,expires=NULL WHERE id=?").run(job.id);db.exec("COMMIT");throw new Error("Job integrity failure");}
      const payload=JSON.parse(job.payload);
      db.prepare("UPDATE portable_manifest_jobs SET state='leased',attempts=attempts+1,lease=?,expires=? WHERE id=?").run(token,at+leaseMs,job.id);
      db.exec("COMMIT");
      return {id:job.id,payload,token};
    }catch(e){try{db.exec("ROLLBACK");}catch{}throw e;}
  }
  function finish(job,ok,result=null){
    const at=now();
    const s=db.prepare("UPDATE portable_manifest_jobs SET state=CASE WHEN ? THEN 'done' WHEN attempts>=? THEN 'dead' ELSE 'ready' END,available=?,lease=NULL,expires=NULL,result=? WHERE id=? AND state='leased' AND lease=? AND expires>?").run(ok?1:0,maxAttempts,at+retryMs,result?JSON.stringify(result):null,job.id,job.token,at);
    return s.changes===1;
  }
  return Object.freeze({
    enqueue,claim,finish,status:id=>summary(row(id)),
    async runOne(bucket){
      const job=claim();if(!job)return null;
      let result;try{result=await writeVerifiedBackupManifest({bucket,...job.payload});}catch{return {id:job.id,recorded:finish(job,false),outcome:"retry_or_dead"};}
      return {id:job.id,recorded:finish(job,true,result),outcome:"verified"};
    },
    close(){db.close();}
  });
}
