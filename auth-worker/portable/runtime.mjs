// Real OID production handler, isolated synthetic state and no external
// delivery credentials. This is an executable compatibility rehearsal only.
import { readFileSync } from "node:fs";
import { acquireRecoveryAuthority } from "./cold-recovery.mjs";
import { openIdentityStorage } from "./sqlite-storage.mjs";
import { loadIdentityWorker } from "./load-worker.mjs";
import { SCHEMA_SQL } from "../src/db.ts";
import { hashPassword } from "../src/crypto.ts";

const routes=new Set([
  "POST /auth/login","POST /auth/refresh","POST /auth/logout","GET /auth/verify","GET /auth/me",
  "GET /auth/2fa/status","POST /auth/2fa/setup","POST /auth/2fa/enable","POST /auth/2fa/disable",
  "POST /auth/2fa/recovery-codes","GET /auth/sessions","DELETE /auth/sessions","POST /auth/sessions/revoke-all"
]);
const emailRoutes=new Set(["POST /auth/register","POST /auth/login/otp/request","POST /auth/login/otp/verify","POST /auth/forgot-password","POST /auth/reset-password","POST /auth/send-verification","POST /auth/verify-email"]);
const bad=(code,error)=>Response.json({error},{status:code,headers:{"cache-control":"no-store"}});

export async function createSyntheticOidRuntime({directory, jwtKey, encryptionKey, accounts=[], mailTransport, witnessDirectory, receiptIdentityToken}){
  if([jwtKey,encryptionKey].some(k=>typeof k!=="string"||! /^[0-9a-f]{64}$/.test(k))||jwtKey===encryptionKey)throw new Error("Separate synthetic 32-byte hex keys required");
  if(receiptIdentityToken!==undefined&&(!/^[0-9a-f]{64}$/.test(receiptIdentityToken)||[jwtKey,encryptionKey].includes(receiptIdentityToken)))throw new Error("Separate synthetic receipt capability key required");
  const receiptIdentity=Boolean(receiptIdentityToken);
  const release=witnessDirectory?acquireRecoveryAuthority(witnessDirectory):()=>{};
  let storage;
  try{storage=openIdentityStorage(directory);}catch(e){release();throw e;}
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
        sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone_number) WHERE phone_number IS NOT NULL");
        for(const a of accounts){
          if(!/^synthetic-[a-z0-9-]{1,80}$/.test(a.id)||!/^synthetic-[a-z0-9-]+@local\.invalid$/.test(a.email)||!/^3id[0-9]{5}$/.test(a.otyaId)||typeof a.password!=="string"||a.password.length<12||a.password.length>128)throw new Error("Only synthetic accounts permitted");
          if(a.receiptPhone!==undefined&&(!receiptIdentity||!/^\+25600000000[1-9]$/.test(a.receiptPhone)))throw new Error("Only synthetic receipt phone fixtures permitted");
          sqlite.prepare("INSERT INTO users(id,otya_id,email,password_hash,is_verified,phone_number,phone_verified_at,phone_verification_method) VALUES(?,?,?,?,1,?,?,?)")
            .run(a.id,a.otyaId,a.email,await hashPassword(a.password),a.receiptPhone??null,a.receiptPhone?new Date().toISOString():null,a.receiptPhone?"egosms":null);
        }
        sqlite.exec("COMMIT");
      }catch(e){sqlite.exec("ROLLBACK");throw e;}
    }else if(accounts.length){throw new Error("Cannot seed an existing rehearsal database");}
    if(receiptIdentity){
      for(const row of sqlite.prepare("SELECT id,phone_number FROM users WHERE phone_number IS NOT NULL").iterate()){
        if(!/^synthetic-[a-z0-9-]{1,80}$/.test(row.id)||!/^\+25600000000[1-9]$/.test(row.phone_number))throw new Error("Non-synthetic receipt phone proof");
      }
    }
    const worker=await loadIdentityWorker();
    const env=Object.freeze({AUTH_DB:DB,AUTH_KV:KV,AUTH_JWT_SECRET:jwtKey,ACCOUNT_ENCRYPTION_KEY:encryptionKey,CORS_ORIGIN:"https://otya.site",OTYA_MCP_OAUTH_ENABLED:"false",...(mailTransport?{OTYA_EMAIL_TRANSPORT:mailTransport}:{}),
      ...(receiptIdentity?{OTYA_CLIENT_RECEIPT_IDENTITY_ENABLED:"true",CLIENT_RECEIPT_SERVICE_TOKEN:receiptIdentityToken}:{})});
    // The existing KV auth code uses read/modify/write. Serialize requests in
    // this single-process rehearsal; this is not a distributed lock or fix to production KV.
    let tail=Promise.resolve(), pending=0, closing=false;
    return Object.freeze({
      async fetch(request){
        const url=new URL(request.url);
        const route=request.method+" "+url.pathname;
        const receiptRoute=receiptIdentity&&(route==="GET /auth/client/onboarding/status"||route==="POST /internal/atlas/receipt-recipient");
        if(url.origin!=="https://oid.internal"||url.search||(!routes.has(route)&&!(mailTransport&&emailRoutes.has(route))&&!receiptRoute))return bad(404,"route_not_available");
        if(route==="POST /auth/register"){
          let data;
          try{data=await request.clone().json();}catch{return bad(400,"invalid_registration");}
          if(typeof data?.email!=="string"||!/^synthetic-[a-z0-9-]+@local\.invalid$/.test(data.email))return bad(400,"synthetic_email_required");
        }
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
      async close(){closing=true;await tail;try{storage.close();}finally{release();}}
    });
  }catch(e){try{storage.close();}finally{release();}throw e;}
}
