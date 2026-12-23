// Resolve only the existing auth-worker's extensionless relative TypeScript
// imports for Node 24. Never rewrite packages, remote imports or other trees.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const base=new URL("../src/",import.meta.url).href;
export async function loadIdentityWorker(){
  const hook=registerHooks({resolve(specifier,context,next){
    if(context.parentURL?.startsWith(base)&&specifier.startsWith("./")&&!/\.[a-z0-9]+$/i.test(specifier)){
      const candidate=new URL(specifier+".ts",context.parentURL);
      if(candidate.href.startsWith(base)&&existsSync(fileURLToPath(candidate)))return next(candidate.href,context);
    }
    return next(specifier,context);
  }});
  try{return (await import("../src/production-entrypoint-miniapp.ts")).default;}
  finally{hook.deregister();}
}
