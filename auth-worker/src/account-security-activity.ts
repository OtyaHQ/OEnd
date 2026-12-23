import { verifyJwt } from './crypto'
import type { D1Database } from './db'

export interface AccountSecurityActivityEnv { AUTH_DB: D1Database; AUTH_JWT_SECRET: string }
const events = [
  'registration','password_login','email_otp_login_verified','google_login','email_verification','password_reset',
  'google_link','logout','phone_verified','client_phone_verified',
] as const
const labels = new Set<string>(events)
const safeId = /^[A-Za-z0-9._:-]{1,128}$/
const json = (body: unknown, status = 200) => Response.json(body,{status,headers:{'cache-control':'private, no-store, max-age=0','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}})
export async function handleAccountSecurityActivity(request:Request,env:AccountSecurityActivityEnv):Promise<Response|null>{
  const url=new URL(request.url)
  if(url.pathname!=='/auth/account/security/activity')return null
  if(request.method!=='GET')return json({error:'method_not_allowed'},405)
  if(url.search)return json({error:'invalid_request'},400)
  const header=request.headers.get('authorization')||''
  if(!header.startsWith('Bearer ')||header.length>8192)return json({error:'unauthorized'},401)
  try {
    const identity=await verifyJwt(header.slice(7),env.AUTH_JWT_SECRET)
    if(!identity||!safeId.test(identity.sub))return json({error:'unauthorized'},401)
    // Query the current account, never a caller-provided account identifier.
    const account=await env.AUTH_DB.prepare('SELECT id,is_verified FROM users WHERE id=? LIMIT 1').bind(identity.sub).first<{id:string,is_verified:number}>()
    if(!account)return json({error:'unauthorized'},401)
    if(account.is_verified!==1)return json({error:'verification_required'},403)
    // A single parameter identifies the user. Do not return request IDs,
    // provider messages, IPs, credentials, other subjects or unknown route text.
    const quoted=events.map(e=>"'"+e+"'").join(',')
    const result=await env.AUTH_DB.prepare(`SELECT event_type,created_at FROM auth_security_events WHERE user_id=? AND status='success' AND event_type IN (${quoted}) ORDER BY created_at DESC,id DESC LIMIT 51`)
      .bind(identity.sub).all<{event_type:string,created_at:string}>()
    if(!Array.isArray(result.results))return json({error:'security_activity_unavailable'},503)
    const rows=result.results.slice(0,50).map(row=>{
      const value=typeof row.created_at==='string'?row.created_at.replace(' ','T'):''
      const normalized=value.endsWith('Z')?value:value+'Z'
      const timestamp=new Date(normalized)
      if(!labels.has(row.event_type)||!Number.isFinite(timestamp.getTime()))throw Error('invalid_activity_record')
      return {event:row.event_type,occurredAt:timestamp.toISOString()}
    })
    return json({ok:true,events:rows,hasMore:result.results.length>50,coverage:'account_linked_success_events_only'})
  }catch{return json({error:'security_activity_unavailable'},503)}
}
