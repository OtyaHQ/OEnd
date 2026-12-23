// Private operator CLI; no live email execution without an explicit switch.
// This deliberately does not start or stop production systems.
import {readOperatorPrivateFile,readOperatorKey} from "../src/portable/operator-private-file.mjs";
import {pathToFileURL} from "node:url";
import {backupStoppedCustomerStack,restoreCustomerBackup,verifyCustomerBackup} from "../src/portable/customer-backup-vault.mjs";
import {promoteCustomerStandby} from "../src/portable/customer-stack-recovery.mjs";
import {drainOwnedMail,recordOwnedMailDelivery,inspectOwnedMail,ingestOwnedMail} from "../src/portable/mail-relay-operator.mjs";
import {publishStoppedCustomerNotice} from "../src/portable/customer-notice-operator.mjs";
const fields=Object.freeze({
  backup:["directory","witnessDirectory","keyFile","directories"],
  "backup-verify":["directories","scratchDirectory","keyFile","digest"],
  restore:["directory","witnessDirectory","keyFile","backupDirectory","digest"],
  promote:["directory","witnessDirectory","expectedActiveSite","digest"],
  "mail-drain":["directory","keyFile","limit"],
  "notice-publish":["directory","witnessDirectory","keyFile","owner","id","text"],
  "mail-status":["directory","keyFile"],
  "mail-report":["directory","keyFile","id","outcome"],
  "mail-ingest":["directory","keyFile","envelopeFrom","envelopeTo","messageFile"]
});
export async function runPortableOperator(command,configPath,{confirmLocalMta=false}={}){
  if(!Object.hasOwn(fields,command))throw new Error("Unknown operator command");
  const config=JSON.parse(readOperatorPrivateFile(configPath,8192));
  if(!config||typeof config!=="object"||Array.isArray(config)||Object.keys(config).some(k=>!fields[command].includes(k)))throw new Error("Invalid operator configuration");
  for(const field of fields[command]){
    if(field==="limit"&&config[field]===undefined)continue;
    if(!Object.hasOwn(config,field))throw new Error("Missing operator setting");
    if(field==="directories"){
      if(!Array.isArray(config[field])||config[field].some(path=>typeof path!=="string"||!path.startsWith("/")))throw new Error("Absolute backup directories required");
    }else if(field!=="limit"&&typeof config[field]!=="string")throw new Error("Invalid operator setting");
  }
  for(const field of ["directory","witnessDirectory","backupDirectory","scratchDirectory"])if(config[field]!==undefined&&!config[field].startsWith("/"))throw new Error("Absolute directory required");
  if(["mail-drain","mail-ingest"].includes(command)&&!confirmLocalMta)throw new Error("Explicit local MTA confirmation required");
  const key=config.keyFile===undefined?undefined:readOperatorKey(config.keyFile);
  switch(command){
    case "backup":return backupStoppedCustomerStack({...config,key});
    case "backup-verify":return verifyCustomerBackup({...config,key});
    case "restore":return {siteId:restoreCustomerBackup({...config,key})};
    case "promote":return {siteId:promoteCustomerStandby(config)};
    case "mail-drain":return drainOwnedMail({...config,key});
    case "notice-publish":return publishStoppedCustomerNotice({...config,key});
    case "mail-status":return inspectOwnedMail({...config,key});
    case "mail-report":return recordOwnedMailDelivery({...config,key});
    case "mail-ingest":{
      const encoded=readOperatorPrivateFile(config.messageFile,43700).trim();
      const raw=Buffer.from(encoded,"base64");
      if(raw.length>32768||raw.toString("base64")!==encoded)throw new Error("Invalid inbound message encoding");
      return ingestOwnedMail({...config,key,raw});
    }
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, , command,configPath,flag,...rest]=process.argv;
  try{
    if(rest.length||(flag!==undefined&&flag!=="--confirm-local-mta")||(flag&&!["mail-drain","mail-ingest"].includes(command)))throw new Error("Invalid operator arguments");
    console.log(JSON.stringify(await runPortableOperator(command,configPath,{confirmLocalMta:flag==="--confirm-local-mta"})));
  }catch{
    // Never log file paths, secrets, email payloads or database error text.
    console.error("Portable operator operation failed; investigate private state before retrying.");
    process.exitCode=1;
  }
}
