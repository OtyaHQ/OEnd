// Operator-run synthetic stack launcher. Loopback only; no cloud credentials,
// public network listener, automatic deployment or real-account import.
import {pathToFileURL} from "node:url";
import {readOperatorPrivateFile,readOperatorKey} from "../src/portable/operator-private-file.mjs";
import {openPortableCustomerStack} from "../src/portable/customer-stack.mjs";
const settings=["directory","witnessDirectory","port","keyFiles","atlasOrigin"];
const fields=["jwt","identity","mail","records"];
export async function openConfiguredCustomerHost(configFile){
  const config=JSON.parse(readOperatorPrivateFile(configFile,8192));
  if(!config||typeof config!=="object"||Array.isArray(config)||Object.keys(config).some(k=>!settings.includes(k)))throw new Error("Invalid host configuration");
  for(const field of ["directory","witnessDirectory"])if(typeof config[field]!=="string"||!config[field].startsWith("/"))throw new Error("Absolute host directories required");
  if(!Number.isInteger(config.port)||config.port<0||config.port>65535||(config.port>0&&config.port<1024))throw new Error("Invalid host port");
  const paths=config.keyFiles;
  if(!paths||typeof paths!=="object"||Array.isArray(paths)||Object.keys(paths).length!==fields.length||fields.some(k=>!Object.hasOwn(paths,k)))throw new Error("Four separate host key files required");
  if(config.atlasOrigin!==undefined&&typeof config.atlasOrigin!=="string")throw new Error("Invalid Atlas origin");
  const keys=Object.fromEntries(fields.map(k=>[k,readOperatorKey(paths[k])]));
  return openPortableCustomerStack({directory:config.directory,witnessDirectory:config.witnessDirectory,keys,listenPort:config.port,atlasOrigin:config.atlasOrigin});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length!==3)throw new Error("Private host config required");
    const stack=await openConfiguredCustomerHost(process.argv[2]);
    const shutdown=async()=>{
      try{await stack.close();}
      catch{console.error("Customer host shutdown failed; confirm all writers are stopped before clearing witness.");process.exitCode=1;}
    };
    process.once("SIGINT",()=>void shutdown());
    process.once("SIGTERM",()=>void shutdown());
    // Publish readiness only after graceful shutdown handlers are installed.
    console.log(JSON.stringify({mode:"synthetic-rehearsal",origin:stack.origin,siteId:stack.siteId}));
  }catch{console.error("Customer host startup failed; inspect private configuration and witness.");process.exitCode=1;}
}
