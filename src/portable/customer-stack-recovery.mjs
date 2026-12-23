// Consistent cold backup for a stopped synthetic customer stack. No
// automatic promotion, live snapshot, production import or distributed lock.
import {createCipheriv,createDecipheriv,createHash,randomBytes} from "node:crypto";
import {openSync,closeSync,fstatSync,readFileSync,writeFileSync,fsyncSync,existsSync,mkdirSync,rmSync,constants} from "node:fs";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {acquireRecoveryAuthority} from "../../auth-worker/portable/cold-recovery.mjs";
import {markRestoredCustomerSite,promoteRestoredCustomerSite,assertActiveCustomerSite,recordCustomerSnapshot} from "./customer-site-authority.mjs";
import {privateRoot,stackFiles} from "./customer-stack.mjs";
const max=32*1024*1024;
const aad=Buffer.from("otya-synthetic-customer-stack-v1");
function secret(key){if(typeof key!=="string"||!/^[a-f0-9]{64}$/.test(key))throw new Error("Separate archive key required");return Buffer.from(key,"hex");}
const hash=data=>createHash("sha256").update(data).digest("hex");
function readPrivate(file){
  const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{const s=fstatSync(fd);if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077)||s.size>max)throw new Error("Unsafe backup source");return readFileSync(fd);}finally{closeSync(fd);}
}
function fileDigests(root){return stackFiles.map(([dir,name])=>hash(readPrivate(join(root,dir,name))));}
function validateRoot(root){
  for(const [dir,name] of stackFiles){
    const folder=join(root,dir);
    if(privateRoot(folder)!==folder)throw new Error("Unsafe backup directory");
    const path=join(folder,name);
    for(const suffix of ["-wal","-shm","-journal"])if(existsSync(path+suffix))throw new Error("Stop and checkpoint the stack before backup");
    if(dir==="identity"&&existsSync(join(folder,"oid-rehearsal.lock")))throw new Error("OID is running");
    // Verify integrity and mode before exposing a restored stack.
    readPrivate(path);
    const db=new DatabaseSync(path,{readOnly:true});
    try{
      if(db.prepare("PRAGMA quick_check").get().quick_check!=="ok")throw new Error("Invalid stack database");
      if(dir==="identity"){
        if(db.prepare("SELECT version FROM _otya_rehearsal_marker").get()?.version!==1)throw new Error("Invalid synthetic identity");
        for(const {email} of db.prepare("SELECT email FROM users").iterate())if(typeof email!=="string"||!/^synthetic-[a-z0-9-]+@local\.invalid$/.test(email))throw new Error("Non-synthetic identity present");
      }else if(dir==="mail"){
        if(db.prepare("SELECT mode FROM portable_mail_mode WHERE id=1").get()?.mode!=="synthetic")throw new Error("Live mail archives not supported");
      }else if(!db.prepare("SELECT id FROM record_key WHERE id=1").get())throw new Error("Invalid records database");
    }finally{db.close();}
  }
}
export function snapshotCustomerStack({directory,witnessDirectory,key}){
  const k=secret(key),release=acquireRecoveryAuthority(witnessDirectory);
  try{
    const root=privateRoot(directory);assertActiveCustomerSite(root,privateRoot(witnessDirectory));validateRoot(root);
    const data=stackFiles.map(([dir,name])=>readPrivate(join(root,dir,name)));
    if(data.reduce((sum,item)=>sum+item.length,0)>max)throw new Error("Stack archive too large");
    const lengths=Buffer.alloc(12);data.forEach((b,i)=>lengths.writeUInt32BE(b.length,i*4));
    const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",k,iv,{authTagLength:16});cipher.setAAD(aad);
    const encrypted=Buffer.concat([cipher.update(Buffer.concat([lengths,...data])),cipher.final()]);
    const archive=Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
    const digest=hash(archive);recordCustomerSnapshot(root,privateRoot(witnessDirectory),digest);
    return {archive,digest};
  }finally{release();}
}
export function restoreCustomerStack({directory,witnessDirectory,key,archive,digest}){
  const k=secret(key);
  if(!Buffer.isBuffer(archive)||archive.length<40||archive.length>max+40||hash(archive)!==digest)throw new Error("Stack archive digest mismatch");
  const d=createDecipheriv("aes-256-gcm",k,archive.subarray(0,12),{authTagLength:16});d.setAAD(aad);d.setAuthTag(archive.subarray(12,28));
  const plain=Buffer.concat([d.update(archive.subarray(28)),d.final()]);
  const sizes=[0,4,8].map(at=>plain.readUInt32BE(at));
  if(sizes.some(n=>n<1)||sizes.reduce((sum,n)=>sum+n,12)!==plain.length)throw new Error("Invalid archive contents");
  const release=acquireRecoveryAuthority(witnessDirectory);
  let created=false;
  try{
    mkdirSync(directory,{mode:0o700});created=true;
    const root=privateRoot(directory);let offset=12;
    for(const [i,[dir,name]] of stackFiles.entries()){
      const folder=join(root,dir);mkdirSync(folder,{mode:0o700});
      const fd=openSync(join(folder,name),"wx",0o600);
      try{writeFileSync(fd,plain.subarray(offset,offset+sizes[i]));fsyncSync(fd);}finally{closeSync(fd);}
      offset+=sizes[i];
    }
    validateRoot(root);
    return markRestoredCustomerSite(root,digest,fileDigests(root));
  }catch(e){if(created)rmSync(directory,{recursive:true,force:true});throw e;}
  finally{release();}
}


// Operator-controlled promotion after restore, with compare-and-set selection.
// Requires the same durable witness as the primary; it cannot fence a server
// using a different witness.
export function promoteCustomerStandby({directory,witnessDirectory,expectedActiveSite,digest}){
  const witness=privateRoot(witnessDirectory),release=acquireRecoveryAuthority(witness);
  try{const root=privateRoot(directory);validateRoot(root);return promoteRestoredCustomerSite(root,witness,{expectedActiveSite,digest,fileDigests:fileDigests(root)});}
  finally{release();}
}
