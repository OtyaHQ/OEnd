// Independent ciphertext copies on operator-selected filesystems. Digests are
// externally supplied for restore. No cloud credentials or automatic deletion.
import {createHash,randomUUID} from "node:crypto";
import {openSync,closeSync,readFileSync,writeFileSync,fsyncSync,fstatSync,linkSync,unlinkSync,constants} from "node:fs";
import {join} from "node:path";
import {privateRoot} from "./customer-stack.mjs";
import {snapshotCustomerStack,restoreCustomerStack} from "./customer-stack-recovery.mjs";
const max=32*1024*1024+40;
const digestPattern=/^[a-f0-9]{64}$/;
const hash=data=>createHash("sha256").update(data).digest("hex");
function check(digest){if(typeof digest!=="string"||!digestPattern.test(digest))throw new Error("Independent expected digest required");}
function filename(root,digest){check(digest);return join(root,digest+".otya-backup");}
export function readCustomerBackup(directory,digest){
  const root=privateRoot(directory),path=filename(root,digest);
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const s=fstatSync(fd);
    if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077)||s.size>max||s.size<40)throw new Error("Unsafe backup copy");
    const archive=readFileSync(fd);
    if(archive.length>max||hash(archive)!==digest)throw new Error("Backup copy digest mismatch");
    return {archive,digest};
  }finally{closeSync(fd);}
}
function syncDirectory(root){const fd=openSync(root,constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(fd);}finally{closeSync(fd);}}
export function replicateCustomerBackup({directories,archive,digest}){
  check(digest);
  if(!Buffer.isBuffer(archive)||archive.length<40||archive.length>max||hash(archive)!==digest)throw new Error("Backup digest mismatch");
  if(!Array.isArray(directories)||directories.length<2||directories.length>8)throw new Error("Two or more independent backup directories required");
  const roots=directories.map(privateRoot);
  if(new Set(roots).size!==roots.length)throw new Error("Backup directories must be distinct");
  for(const root of roots){
    const target=filename(root,digest),temp=join(root,".backup-"+randomUUID()),fd=openSync(temp,"wx",0o600);
    try{
      try{writeFileSync(fd,archive);fsyncSync(fd);}finally{closeSync(fd);}
      try{linkSync(temp,target);}catch(e){if(e.code!=="EEXIST")throw e;}
      syncDirectory(root);
      // Existing copies are never overwritten, even when corrupt.
      readCustomerBackup(root,digest);
    }finally{unlinkSync(temp);syncDirectory(root);}
  }
  return Object.freeze({digest,bytes:archive.length,copies:roots.length});
}
export function backupStoppedCustomerStack({directory,witnessDirectory,key,directories}){
  const snapshot=snapshotCustomerStack({directory,witnessDirectory,key});
  return replicateCustomerBackup({directories,...snapshot});
}
export function restoreCustomerBackup({directory,witnessDirectory,key,backupDirectory,digest}){
  return restoreCustomerStack({directory,witnessDirectory,key,...readCustomerBackup(backupDirectory,digest)});
}
