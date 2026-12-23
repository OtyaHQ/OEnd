// One bounded operator-owned local relay drain. A crash leaves the lock and
// submitting rows; do not remove the lock until the old relay is fenced.
import {openSync,closeSync,unlinkSync,statSync,realpathSync} from "node:fs";
import {join} from "node:path";
import {openMailOutbox,createSendmailSubmitter} from "./mail-outbox.mjs";
function takeLock(directory){
  const root=realpathSync(directory),info=statSync(root);
  if(!info.isDirectory()||info.uid!==process.getuid()||(info.mode&0o077))throw new Error("Private relay directory required");
  const path=join(root,"otya-mail-relay.lock"),fd=openSync(path,"wx",0o600);
  return ()=>{closeSync(fd);unlinkSync(path);};
}
export async function drainOwnedMail({directory,key,submitter=createSendmailSubmitter(),limit=25}){
  if(!Number.isInteger(limit)||limit<1||limit>100||typeof submitter!=="function")throw new Error("Invalid relay drain limits");
  const release=takeLock(directory);
  let box;
  try{
    box=openMailOutbox(directory,{key,syntheticOnly:false});
    const interrupted=box.markInterruptedUnknown(),expired=box.purgeExpiredPayloads();
    let submitted=0,accepted=0,unknown=0;
    for(let i=0;i<limit;i++){
      const result=await box.submitOne(submitter);
      if(!result)break;
      submitted++;
      if(result.state==="accepted")accepted++;
      else unknown++;
    }
    return {interrupted,expired,submitted,accepted,unknown,summary:box.summary()};
  }finally{box?.close();release();}
}
export function recordOwnedMailDelivery({directory,key,id,outcome}){
  const release=takeLock(directory);
  let box;
  try{box=openMailOutbox(directory,{key,syntheticOnly:false});return box.recordDelivery(id,outcome);}
  finally{box?.close();release();}
}
