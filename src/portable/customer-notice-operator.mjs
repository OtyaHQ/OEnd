// Trusted local operator only; no browser-selected recipient or public endpoint.
// Use the same exclusive witness as the stopped synthetic stack.
import {DatabaseSync} from "node:sqlite";
import {statSync,realpathSync,existsSync} from "node:fs";
import {join} from "node:path";
import {acquireRecoveryAuthority} from "../../auth-worker/portable/cold-recovery.mjs";
import {assertActiveCustomerSite} from "./customer-site-authority.mjs";
import {privateRoot} from "./customer-stack.mjs";
import {openPrivateRecords} from "./private-records.mjs";
export function publishStoppedCustomerNotice({directory,witnessDirectory,key,owner,id,text}){
  if(typeof owner!=="string"||!/^[a-zA-Z0-9_-]{1,96}$/.test(owner))throw new Error("Invalid notice recipient");
  const root=privateRoot(directory),witness=privateRoot(witnessDirectory),release=acquireRecoveryAuthority(witness);
  let records,db;
  try{
    assertActiveCustomerSite(root,witness);
    const identity=join(root,"identity"),file=join(identity,"oid-rehearsal.sqlite");
    if(privateRoot(identity)!==identity||existsSync(join(identity,"oid-rehearsal.lock")))throw new Error("Stop identity before publishing");
    const info=statSync(file);
    if(realpathSync(file)!==file||!info.isFile()||info.uid!==process.getuid()||(info.mode&0o077))throw new Error("Unsafe identity file");
    for(const suffix of ["-wal","-shm","-journal"])if(existsSync(file+suffix))throw new Error("Stop and checkpoint identity");
    db=new DatabaseSync(file,{readOnly:true});
    if(db.prepare("SELECT version FROM _otya_rehearsal_marker").get()?.version!==1)throw new Error("Invalid synthetic identity");
    const account=db.prepare("SELECT email,is_verified FROM users WHERE id=?").get(owner);
    if(!account||account.is_verified!==1||!/^synthetic-[a-z0-9-]+@local\.invalid$/.test(account.email))throw new Error("Verified synthetic recipient required");
    const folder=join(root,"records");if(privateRoot(folder)!==folder)throw new Error("Unsafe records folder");
    if(!existsSync(join(folder,"otya-records.sqlite")))throw new Error("Existing records required");
    records=openPrivateRecords(folder,{key});
    return {id:records.publishNotice(owner,id,text)};
  }finally{try{records?.close();db?.close();}finally{release();}}
}
