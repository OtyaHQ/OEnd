import { verifyJwt } from './crypto'
import { readBoundedJsonObject } from './bounded-json'
import { getUserById, type D1Database } from './db'
import { resolveEgoSmsSecret, UGANDA_E164_PHONE_RE } from './egosms'

export interface ClientReceiptEnv {
  AUTH_DB: D1Database
  AUTH_JWT_SECRET: string
  CLIENT_AUTOMATIC_RECEIPTS_ENABLED?: string | boolean
  CLIENT_RECEIPT_SERVICE_TOKEN?: string | { get(): Promise<string> }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: {'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}
})
const enabled = (env: ClientReceiptEnv) => env.CLIENT_AUTOMATIC_RECEIPTS_ENABLED === 'true' || env.CLIENT_AUTOMATIC_RECEIPTS_ENABLED === true
const idPattern = /^[A-Za-z0-9._:-]{1,128}$/
const unavailable = () => json({error:'automatic_receipts_unavailable'},503)
async function hmac(secret: string, scope: unknown[]): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign'])
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(JSON.stringify(scope)))), x=>x.toString(16).padStart(2,'0')).join('')
}
async function currentUser(request: Request, env: ClientReceiptEnv) {
  const header=request.headers.get('authorization') || ''
  if (!header.startsWith('Bearer ') || header.length>8192) return null
  const claims=await verifyJwt(header.slice(7),env.AUTH_JWT_SECRET)
  return claims?.sub && idPattern.test(claims.sub) ? getUserById(env.AUTH_DB,claims.sub) : null
}
function verifiedEmail(user: {is_verified?:number;email?:string|null}) {
  return user.is_verified===1 && typeof user.email==='string' && user.email.trim().length>0
}
function validVerificationVersion(version:unknown) {
  if(typeof version!=='string')return false
  const timestamp=Date.parse(version)
  return Number.isFinite(timestamp) && timestamp>0 && timestamp<=Date.now()
}
function validPhone(user: {phone_number?: string|null; phone_verified_at?: string|null;phone_verification_method?:string|null}) {
  return typeof user.phone_number==='string' && UGANDA_E164_PHONE_RE.test(user.phone_number) &&
    user.phone_verification_method==='egosms' && validVerificationVersion(user.phone_verified_at)
}
function timingEqual(a:string,b:string) {
  if (a.length!==b.length) return false
  let mismatch=0
  for(let i=0;i<a.length;i++) mismatch |= a.charCodeAt(i)^b.charCodeAt(i)
  return mismatch===0
}
async function bindingDigest(env:ClientReceiptEnv, subject:string, phone:string, version:string) {
  return hmac(env.AUTH_JWT_SECRET,['receipt-consent-v1',subject,phone,version])
}
async function reserve(env:ClientReceiptEnv, scope:unknown[], max:number):Promise<boolean> {
  const bucket=await hmac(env.AUTH_JWT_SECRET,['auto-receipt-rate-v1',...scope])
  const now=Math.floor(Date.now()/1000), cutoff=now-60
  const result=await env.AUTH_DB.prepare(`
    INSERT INTO auth_otp_rate_limits(bucket_key,window_started_at,request_count)
    VALUES(?,?,1)
    ON CONFLICT(bucket_key) DO UPDATE SET
      window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END,
      request_count=CASE WHEN window_started_at<=? THEN 1 ELSE request_count+1 END,
      updated_at=datetime('now')
    WHERE window_started_at<=? OR request_count<?
    RETURNING request_count
  `).bind(bucket,now,cutoff,cutoff,cutoff,max).first()
  return result!==null
}
export async function handleClientReceiptRecipient(request:Request,env:ClientReceiptEnv):Promise<Response|null> {
  const url=new URL(request.url)
  const preference=url.pathname==='/auth/client/receipts/preference'
  const resolve=url.pathname==='/internal/atlas/receipt-recipient'
  if (!preference && !resolve) return null
  if(url.search) return json({error:'invalid_request'},400)
  if (resolve) {
    if(request.method!=='POST') return json({error:'method_not_allowed'},405)
    // This capability is only called by Atlas's private OID service binding.
    if(url.origin!=='https://oid') return json({error:'service_not_allowed'},403)
    // Separate service capability: never reuse an SMS/invitation credential.
    const secret=await resolveEgoSmsSecret(env.CLIENT_RECEIPT_SERVICE_TOKEN)
    const supplied=request.headers.get('x-otya-service-token')||''
    if(request.headers.get('x-otya-service')!=='atlas-receipts'||secret.length<32||secret.length>512||!timingEqual(secret,supplied))
      return json({error:'service_not_allowed'},403)
    if(!enabled(env)) return unavailable()
    try {
      const actor=await currentUser(request,env)
      if(!actor || !verifiedEmail(actor)) return json({error:'verification_required'},403)
      if(!(await reserve(env,['actor',actor.id],40))) return json({error:'rate_limited'},429)
      const body=await readBoundedJsonObject(request,1024)
      const phone=body?.phone_number, branch=body?.branch_id
      if(!body || Object.keys(body).some(k=>k!=='phone_number'&&k!=='branch_id') ||
        typeof phone!=='string'||!UGANDA_E164_PHONE_RE.test(phone)||typeof branch!=='string'||!idPattern.test(branch))
        return json({error:'invalid_request'},400)
      if(!(await reserve(env,['branch',branch],180))) return json({error:'rate_limited'},429)
      // Never match a local directory, historical number, alias proposal or unverified claim.
      const rows=(await env.AUTH_DB.prepare(`
        SELECT u.id,u.phone_verified_at,p.phone_binding_digest
        FROM users u JOIN client_receipt_preferences p ON p.user_id=u.id
        WHERE u.phone_number=? AND u.is_verified=1 AND length(trim(u.email))>0 AND
          u.phone_verification_method='egosms' AND u.phone_verified_at IS NOT NULL AND
          p.enabled=1 AND p.verification_version=u.phone_verified_at LIMIT 2
      `).bind(phone).all<{id:string;phone_verified_at:string;phone_binding_digest:string}>()).results
      if(rows.length!==1 || !idPattern.test(rows[0].id) || !validVerificationVersion(rows[0].phone_verified_at)) return json({ok:true,recipient_subject:null})
      const row=rows[0]
      const expected=await bindingDigest(env,row.id,phone,row.phone_verified_at)
      return json({ok:true,recipient_subject:timingEqual(expected,row.phone_binding_digest)?row.id:null})
    }catch{return unavailable()}
  }
  if(!['GET','PATCH'].includes(request.method)) return json({error:'method_not_allowed'},405)
  try {
    const user=await currentUser(request,env)
    if(!user) return json({error:'unauthorized'},401)
    const eligible=verifiedEmail(user) && validPhone(user)
    if(request.method==='PATCH') {
      const body=await readBoundedJsonObject(request,128)
      if(!body || Object.keys(body).length!==1 || typeof body.enabled!=='boolean')return json({error:'invalid_request'},400)
      // Withdrawal stays available even while the rollout is disabled.
      if(body.enabled && !enabled(env))return unavailable()
      if(body.enabled && !eligible)return json({error:'verification_required'},403)
      // Bound authenticated opt-in mutations without ever rate-limiting withdrawal.
      if(body.enabled && !(await reserve(env,['consent',user.id],10)))return json({error:'rate_limited'},429)
      const digest=body.enabled?await bindingDigest(env,user.id,user.phone_number!,user.phone_verified_at!):null
      const version=body.enabled?user.phone_verified_at:null
      // Guard against phone changes between reading identity and writing consent.
      const result=await env.AUTH_DB.prepare(`
        INSERT INTO client_receipt_preferences(user_id,enabled,phone_binding_digest,verification_version)
        SELECT id,?,?,? FROM users WHERE id=? AND (?=0 OR (is_verified=1 AND length(trim(email))>0
          AND phone_verification_method='egosms' AND phone_number=? AND phone_verified_at=?))
        ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,phone_binding_digest=excluded.phone_binding_digest,
          verification_version=excluded.verification_version,updated_at=CURRENT_TIMESTAMP
      `).bind(body.enabled?1:0,digest,version,user.id,body.enabled?1:0,user.phone_number,version).run()
      if(result.meta.changes!==1)return json({error:'verification_changed'},409)
    }
    const pref=await env.AUTH_DB.prepare('SELECT enabled,phone_binding_digest,verification_version FROM client_receipt_preferences WHERE user_id=?')
      .bind(user.id).first<{enabled:number;phone_binding_digest:string|null;verification_version:string|null}>()
    const active=eligible && pref?.enabled===1 && pref.verification_version===user.phone_verified_at &&
      typeof pref.phone_binding_digest==='string' && timingEqual(pref.phone_binding_digest,await bindingDigest(env,user.id,user.phone_number!,user.phone_verified_at!))
    return json({ok:true,enabled:Boolean(active),eligible,available:enabled(env)})
  }catch{return unavailable()}
}
