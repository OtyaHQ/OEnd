// Real OID production handler, isolated synthetic state and no external
// delivery credentials. This is an executable compatibility rehearsal only.
import { readFileSync } from "node:fs";
import { openIdentityStorage } from "./sqlite-storage.mjs";
import { loadIdentityWorker } from "./load-worker.mjs";
import { SCHEMA_SQL } from "../src/db.ts";
import { hashPassword } from "../src/crypto.ts";

const routes=new Set([
  "POST /auth/login","POST /auth/refresh","POST /auth/logout","GET /auth/verify","GET /auth/me",
  "GET /auth/2fa/status","POST /auth/2fa/setup","POST /auth/2fa/enable","POST /auth/2fa/disable",
  "POST /auth/2fa/recovery-codes","GET /auth/sessions","DELETE /auth/sessions","POST /auth/sessions/revoke-all"
]);
const bad=(code,error)=>Response.json({error},{status:code,headers:{"cache-control":"no-store"}});

export async function createSyntheticOidRuntime({directory, jwtKey, encryptionKey, accounts=[]}){
  if([jwtKey,encryptionKey].some(k=>typeof k!=="string"||! /^[0-9a-f]{64}$/.test(k))||jwtKey===encryptionKey)throw new Error("Separate synthetic 32-byte hex keys required");
  const storage=openIdentityStorage(directory);
  try {
    const {sqlite,DB,KV}=storage;
    const initialized=sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name='users' AND type='table'").get();
    if(!initialized){
      sqlite.exec("BEGIN IMMEDIATE");
      try{
        sqlite.exec(SCHEMA_SQL);
        // Additive migrations needed by the tested routes; other OID routes are not exposed.
        for(const name of ["20260912_auth_security_events.sql","20261126_user_consent.sql"]){
          sqlite.exec(readFileSync(new URL("../migrations/"+name,import.meta.url),"utf8"));
        }
        sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_otya_id ON users(otya_id) WHERE otya_id IS NOT NULL");
        for(const a of accounts){
          if(!/^synthetic-[a-z0-9-]{1,80}$/.test(a.id)||!/^synthetic-[a-z0-9-]+@local\.invalid$/.test(a.email)||!/^3id[0-9]{5}$/.test(a.otyaId)||typeof a.password!=="string"||a.password.length<12||a.password.length>128)throw new Error("Only synthetic accounts permitted");
          sqlite.prepare("INSERT INTO users(id,otya_id,email,password_hash,is_verified) VALUES(?,?,?,?,1)").run(a.id,a.otyaId,a.email,await hashPassword(a.password));
        }
        sqlite.exec("COMMIT");
      }catch(e){sqlite.exec("ROLLBACK");throw e;}
    }else if(accounts.length){throw new Error("Cannot seed an existing rehearsal database");}
    const worker=await loadIdentityWorker();
    const env=Object.freeze({AUTH_DB:DB,AUTH_KV:KV,AUTH_JWT_SECRET:jwtKey,ACCOUNT_ENCRYPTION_KEY:encryptionKey,CORS_ORIGIN:"https://otya.site",OTYA_MCP_OAUTH_ENABLED:"false"});
    // The existing KV auth code uses read/modify/write. Serialize requests in
    // this single-process rehearsal; this is not a distributed lock or fix to production KV.
    let tail=Promise.resolve(), pending=0, closing=false;
    return Object.freeze({
      async fetch(request){
        const url=new URL(request.url);
        if(url.origin!=="https://oid.internal"||url.search||!routes.has(request.method+" "+url.pathname))return bad(404,"route_not_available");
        if(closing||pending>=32)return bad(503,"identity_unavailable");
        pending++;
        const result=tail.then(async()=>{
          // All routes with a bearer, other than verification itself, require a current account.
          const token=request.headers.get("authorization");
          if(token&&url.pathname!=="/auth/verify"){
            const verified=await worker.fetch(new Request("https://oid.internal/auth/verify",{headers:{authorization:token}}),env);
            if(!verified.ok)return verified;
          }
          return worker.fetch(request,env);
        }).catch(()=>bad(503,"identity_unavailable")).finally(()=>pending--);
        tail=result.then(()=>{},()=>{});
        return result;
      },
      async close(){closing=true;await tail;storage.close();}
    });
  }catch(e){storage.close();throw e;}
}
