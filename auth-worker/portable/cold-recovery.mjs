// Offline synthetic OID cold recovery. Shared filesystem witness only;
// no distributed fencing, stale-lock removal or automatic promotion.
import {openSync,closeSync,unlinkSync,realpathSync,statSync,existsSync,readFileSync,writeFileSync,constants} from "node:fs";
import {join} from "node:path";
import {createCipheriv,createDecipheriv,createHash,randomBytes} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
const MAX=64*1024*1024,filename="oid-rehearsal.sqlite";
function privateDir(directory){
  const real=realpathSync(directory),s=statSync(real);
  if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077))throw new Error("Private recovery directory required");
  return real;
}
export function acquireRecoveryAuthority(directory){
  const lock=join(privateDir(directory),"otya-oid-witness.lock"),fd=openSync(lock,"wx",0o600);
  let closed=false;
  return ()=>{if(!closed){closed=true;closeSync(fd);unlinkSync(lock);}};
}
function secret(key){
  if(typeof key!=="string"||!/^[a-f0-9]{64}$/.test(key))throw new Error("Separate recovery key required");
  return Buffer.from(key,"hex");
}
function stopped(directory){
  const root=privateDir(directory);
  for(const name of ["oid-rehearsal.lock",filename+"-wal",filename+"-journal",filename+"-shm"])if(existsSync(join(root,name)))throw new Error("Identity must be stopped and checkpointed");
  return join(root,filename);
}
function verifySynthetic(file){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    if(db.prepare("PRAGMA quick_check").get().quick_check!=="ok"||db.prepare("SELECT version FROM _otya_rehearsal_marker").get()?.version!==1)throw new Error("Invalid synthetic database");
    for(const {email} of db.prepare("SELECT email FROM users").iterate())if(typeof email!=="string"||!/^synthetic-[a-z0-9-]+@local\.invalid$/.test(email))throw new Error("Non-synthetic identity present");
  }finally{db.close();}
}
function sha(value){return createHash("sha256").update(value).digest("hex");}
export function snapshotSyntheticIdentity({directory,witnessDirectory,key}){
  const k=secret(key),release=acquireRecoveryAuthority(witnessDirectory);
  try{
    const file=stopped(directory),s=statSync(file);
    if(realpathSync(file)!==file||!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077)||s.size>MAX)throw new Error("Unsafe recovery source");
    verifySynthetic(file);
    const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",k,iv,{authTagLength:16});
    cipher.setAAD(Buffer.from("otya-synthetic-oid-v1"));
    const payload=Buffer.concat([cipher.update(readFileSync(file)),cipher.final()]);
    const archive=Buffer.concat([iv,cipher.getAuthTag(),payload]);
    return {archive,digest:sha(archive)};
  }finally{release();}
}
export function restoreSyntheticIdentity({directory,witnessDirectory,key,archive,digest}){
  const k=secret(key);
  if(!Buffer.isBuffer(archive)||archive.length<29||archive.length>MAX+28||sha(archive)!==digest)throw new Error("Recovery digest mismatch");
  const d=createDecipheriv("aes-256-gcm",k,archive.subarray(0,12),{authTagLength:16});d.setAuthTag(archive.subarray(12,28));d.setAAD(Buffer.from("otya-synthetic-oid-v1"));
  const data=Buffer.concat([d.update(archive.subarray(28)),d.final()]);
  const release=acquireRecoveryAuthority(witnessDirectory);
  try{
    const file=stopped(directory),fd=openSync(file,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY,0o600);
    try{try{writeFileSync(fd,data);}finally{closeSync(fd);}verifySynthetic(file);}
    catch(e){unlinkSync(file);throw e;}
  }finally{release();}
}
