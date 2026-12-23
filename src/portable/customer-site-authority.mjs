// Persistent site selection on the same cooperating filesystem witness.
// All callers hold the OID witness lock. No distributed quorum or remote fencing.
import {openSync,closeSync,readFileSync,writeFileSync,fsyncSync,fstatSync,renameSync,unlinkSync,constants} from "node:fs";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
const sitePattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const digestPattern=/^[0-9a-f]{64}$/;
const validFileDigests=value=>Array.isArray(value)&&value.length===3&&value.every(d=>typeof d==="string"&&digestPattern.test(d));
function read(path){
  let fd;
  try{fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);}catch(e){if(e.code==="ENOENT")return null;throw e;}
  try{
    const s=fstatSync(fd);
    if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077)||s.size>2048)throw new Error("Unsafe site authority file");
    return JSON.parse(readFileSync(fd,"utf8"));
  }finally{closeSync(fd);}
}
function syncDirectory(folder){const fd=openSync(folder,constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(fd);}finally{closeSync(fd);}}
function write(folder,name,data){
  const temp=join(folder,".authority-"+randomUUID()),target=join(folder,name);
  const fd=openSync(temp,"wx",0o600);
  try{try{writeFileSync(fd,JSON.stringify(data));fsyncSync(fd);}finally{closeSync(fd);}renameSync(temp,target);syncDirectory(folder);}
  catch(e){try{unlinkSync(temp);}catch{}throw e;}
}
function site(folder){
  const value=read(join(folder,"customer-site.json"));
  if(value&&(!sitePattern.test(value.id)||value.version!==1||(value.restoredFrom!==null&&!digestPattern.test(value.restoredFrom))||(value.fileDigests!==undefined&&!validFileDigests(value.fileDigests))))throw new Error("Invalid site identity");
  return value;
}
function selected(witness){
  const value=read(join(witness,"customer-active-site.json"));
  if(value&&(!sitePattern.test(value.id)||!Number.isSafeInteger(value.generation)||value.generation<1||value.version!==1||(value.latestSnapshot!==undefined&&!digestPattern.test(value.latestSnapshot))))throw new Error("Invalid active site");
  return value;
}
// Only call while an exclusive witness is held.
export function selectCustomerSite(folder,witness){
  let local=site(folder);
  const active=selected(witness);
  if(active&&(!local||active.id!==local.id))throw new Error("Customer site is not selected");
  if(!active&&local)throw new Error("Active-site witness missing; operator recovery required");
  if(!local){local={version:1,id:randomUUID(),restoredFrom:null};write(folder,"customer-site.json",local);}
  if(!active)write(witness,"customer-active-site.json",{version:1,id:local.id,generation:1});
  return local.id;
}
export function markRestoredCustomerSite(folder,digest,fileDigests){
  if(!digestPattern.test(digest)||!validFileDigests(fileDigests)||site(folder))throw new Error("Invalid restored site");
  const local={version:1,id:randomUUID(),restoredFrom:digest,fileDigests};
  write(folder,"customer-site.json",local);
  return local.id;
}
export function promoteRestoredCustomerSite(folder,witness,{expectedActiveSite,digest,fileDigests}){
  const active=selected(witness),local=site(folder);
  if(!active||active.id!==expectedActiveSite||!local||local.id===active.id||local.restoredFrom!==digest||active.latestSnapshot!==digest||!digestPattern.test(digest))throw new Error("Standby promotion precondition failed");
  // The active site can change legitimately, but an inactive restored candidate
  // must still match the exact bytes verified at restore time.
  if(!validFileDigests(local.fileDigests)||!validFileDigests(fileDigests)||!local.fileDigests.every((d,i)=>d===fileDigests[i]))throw new Error("Standby integrity precondition failed; restore again");
  if(active.generation===Number.MAX_SAFE_INTEGER)throw new Error("Site generation exhausted");
  write(witness,"customer-active-site.json",{version:1,id:local.id,generation:active.generation+1});
  return local.id;
}


export function assertActiveCustomerSite(folder,witness){
  const local=site(folder),active=selected(witness);
  if(!local||!active||local.id!==active.id)throw new Error("Customer site is not selected");
  return local.id;
}

// Record the newest cold snapshot while the same exclusive witness is held.
export function recordCustomerSnapshot(folder,witness,digest){
  if(!digestPattern.test(digest))throw new Error("Invalid stack digest");
  assertActiveCustomerSite(folder,witness);
  const active=selected(witness);
  write(witness,"customer-active-site.json",{...active,latestSnapshot:digest});
}
