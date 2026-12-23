// Integrated, operator-owned synthetic customer service. One shared witness
// covers every cooperating stack and cold backup. No production ingress.
import {mkdirSync,statSync,realpathSync} from "node:fs";
import {join} from "node:path";
import {acquireRecoveryAuthority} from "../../auth-worker/portable/cold-recovery.mjs";
import {selectCustomerSite} from "./customer-site-authority.mjs";
import {createSyntheticOidRuntime} from "../../auth-worker/portable/runtime.mjs";
import {openMailOutbox} from "./mail-outbox.mjs";
import {openPrivateRecords} from "./private-records.mjs";
import {createOidLoopback,createPortableGateway} from "./oend-gateway.mjs";
export function privateRoot(directory){
  const path=realpathSync(directory),stat=statSync(path);
  if(!stat.isDirectory()||stat.uid!==process.getuid()||(stat.mode&0o077))throw new Error("Private stack directory required");
  return path;
}
export const stackFiles=Object.freeze([["identity","oid-rehearsal.sqlite"],["mail","otya-mail.sqlite"],["records","otya-records.sqlite"]].map(Object.freeze));
export async function openPortableCustomerStack({directory,witnessDirectory,keys,accounts=[],atlasOrigin,listenPort=0}){
  const root=privateRoot(directory);
  if(!Number.isInteger(listenPort)||listenPort<0||listenPort>65535||(listenPort>0&&listenPort<1024))throw new Error("Invalid private customer port");
  if(!keys||[keys.jwt,keys.identity,keys.mail,keys.records].some(k=>typeof k!=="string"||!/^[a-f0-9]{64}$/.test(k))||new Set([keys.jwt,keys.identity,keys.mail,keys.records]).size!==4)throw new Error("Separate keys required");
  const witness=privateRoot(witnessDirectory),release=acquireRecoveryAuthority(witness);
  let mail,records,runtime,oid,gateway,closing;
  const close=()=>closing??=(async()=>{
    // All services must stop before the witness is released. Failed cleanup is
    // fail-closed: operator must establish that no writers are running.
    await gateway?.close();await oid?.close();await runtime?.close();records?.close();mail?.close();release();
  })();
  try{
    const siteId=selectCustomerSite(root,witness);
    for(const [dir] of stackFiles){const path=join(root,dir);mkdirSync(path,{recursive:true,mode:0o700});if(privateRoot(path)!==path)throw new Error("Unsafe stack directory");}
    mail=openMailOutbox(join(root,"mail"),{key:keys.mail});
    records=openPrivateRecords(join(root,"records"),{key:keys.records});
    runtime=await createSyntheticOidRuntime({directory:join(root,"identity"),jwtKey:keys.jwt,encryptionKey:keys.identity,accounts,mailTransport:mail.transport});
    oid=createOidLoopback(runtime);const oidOrigin=await oid.listen();
    gateway=createPortableGateway({oidOrigin,atlasOrigin:atlasOrigin??oidOrigin,records});
    const origin=await gateway.listen(listenPort);
    return Object.freeze({origin,mail,records,siteId,close});
  }catch(e){await close();throw e;}
}
