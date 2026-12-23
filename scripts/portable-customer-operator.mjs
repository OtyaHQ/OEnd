// Private operator CLI; no live email execution without an explicit switch.
// This deliberately does not start or stop production systems.
import {openSync,closeSync,readFileSync,fstatSync,constants} from "node:fs";
import {pathToFileURL} from "node:url";
import {backupStoppedCustomerStack,restoreCustomerBackup} from "../src/portable/customer-backup-vault.mjs";
import {promoteCustomerStandby} from "../src/portable/customer-stack-recovery.mjs";
import {drainOwnedMail,recordOwnedMailDelivery} from "../src/portable/mail-relay-operator.mjs";
function readPrivate(path,max){
  if(typeof path!=="string"||!path.startsWith("/"))throw new Error("Absolute private file required");
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const s=fstatSync(fd);
    if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077)||s.size>max)throw new Error("Unsafe operator file");
    const value=readFileSync(fd,"utf8");
    if(Buffer.byteLength(value)>max)throw new Error("Operator file too large");
    return value;
  }finally{closeSync(fd);}
}
const fields=Object.freeze({
  backup:["directory","witnessDirectory","keyFile","directories"],
  restore:["directory","witnessDirectory","keyFile","backupDirectory","digest"],
  promote:["directory","witnessDirectory","expectedActiveSite","digest"],
  "mail-drain":["directory","keyFile","limit"],
  "mail-report":["directory","keyFile","id","outcome"]
});
export async function runPortableOperator(command,configPath,{confirmLocalMta=false}={}){
  if(!Object.hasOwn(fields,command))throw new Error("Unknown operator command");
  const config=JSON.parse(readPrivate(configPath,8192));
  if(!config||typeof config!=="object"||Array.isArray(config)||Object.keys(config).some(k=>!fields[command].includes(k)))throw new Error("Invalid operator configuration");
  for(const field of fields[command]){
    if(field==="limit"&&config[field]===undefined)continue;
    if(!Object.hasOwn(config,field))throw new Error("Missing operator setting");
    if(field==="directories"){
      if(!Array.isArray(config[field])||config[field].some(path=>typeof path!=="string"||!path.startsWith("/")))throw new Error("Absolute backup directories required");
    }else if(field!=="limit"&&typeof config[field]!=="string")throw new Error("Invalid operator setting");
  }
  for(const field of ["directory","witnessDirectory","backupDirectory"])if(config[field]!==undefined&&!config[field].startsWith("/"))throw new Error("Absolute directory required");
  if(command==="mail-drain"&&!confirmLocalMta)throw new Error("Explicit local MTA confirmation required");
  const key=config.keyFile===undefined?undefined:readPrivate(config.keyFile,128).trim();
  if(key!==undefined&&!/^[a-f0-9]{64}$/.test(key))throw new Error("Invalid private key file");
  switch(command){
    case "backup":return backupStoppedCustomerStack({...config,key});
    case "restore":return {siteId:restoreCustomerBackup({...config,key})};
    case "promote":return {siteId:promoteCustomerStandby(config)};
    case "mail-drain":return drainOwnedMail({...config,key});
    case "mail-report":return recordOwnedMailDelivery({...config,key});
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, , command,configPath,flag,...rest]=process.argv;
  try{
    if(rest.length||(flag!==undefined&&flag!=="--confirm-local-mta")||(flag&&command!=="mail-drain"))throw new Error("Invalid operator arguments");
    console.log(JSON.stringify(await runPortableOperator(command,configPath,{confirmLocalMta:flag==="--confirm-local-mta"})));
  }catch{
    // Never log file paths, secrets, email payloads or database error text.
    console.error("Portable operator operation failed; investigate private state before retrying.");
    process.exitCode=1;
  }
}
