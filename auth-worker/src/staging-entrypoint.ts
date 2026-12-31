import oid from './production-entrypoint-miniapp'
import { signJwt } from './crypto'
import { readBoundedJsonObject } from './bounded-json'
import { sendResendEmail } from './resend'

type StagingEnv = Parameters<typeof oid.fetch>[1] & {
  OID_STAGING_ACCESS_TOKEN?: string
  OID_STAGING_DASHBOARD_AUTH_ENABLED?: string
  OID_STAGING_DASHBOARD_TOKEN?: string
  OID_STAGING_OWNER_EMAIL?: string
  OID_STAGING_EMAIL_API_KEY?: string
}

async function matchesSecret(provided: string, expected: string): Promise<boolean> {
  if (provided.length < 32 || provided.length > 128 || expected.length < 32 || expected.length > 128) return false
  const encoder = new TextEncoder()
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  const left = new Uint8Array(a)
  const right = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i]
  return diff === 0
}

async function authorized(request: Request, env: StagingEnv): Promise<boolean> {
  return matchesSecret(request.headers.get('x-oid-staging-token') ?? '', env.OID_STAGING_ACCESS_TOKEN ?? '')
}

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}


const DASHBOARD_OWNER_ID = 'synthetic-owner'
const GENERIC_OTP = { ok: true, message: 'If an Otya account exists for that email, a sign-in code has been sent.' }

// Dedicated, opt-in dashboard broker. It can never create identities or call
// provider/account-management routes. Both old rehearsal and new sign-in remain
// isolated from production; only this one synthetic owner can obtain a session.
async function dashboardAuth(request: Request, env: StagingEnv): Promise<Response> {
  const key = env.OID_STAGING_DASHBOARD_TOKEN ?? ''
  if (env.OID_STAGING_DASHBOARD_AUTH_ENABLED !== 'true' ||
      key === env.OID_STAGING_ACCESS_TOKEN ||
      !await matchesSecret(request.headers.get('x-oid-staging-dashboard-token') ?? '', key)) return json({error:'not_found'},404)
  const email = (env.OID_STAGING_OWNER_EMAIL ?? '').trim().toLowerCase()
  const emailKey = env.OID_STAGING_EMAIL_API_KEY ?? ''
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254 ||
      emailKey.length < 20 || env.RESEND_API_KEY || env.OTYA_EMAIL_TRANSPORT || env.EMAIL || !env.AUTH_DB) {
    return json({error:'staging_identity_unavailable'},503)
  }
  // Require the exact pre-provisioned staging account, not a customer account,
  // auto-registration, public email input, or a production identity copy.
  try {
    const row = await env.AUTH_DB.prepare('SELECT id,email FROM users WHERE id=? LIMIT 1')
      .bind(DASHBOARD_OWNER_ID).first<{id:string,email:string}>()
    if (row?.id !== DASHBOARD_OWNER_ID || row.email?.trim().toLowerCase() !== email)
      return json({error:'staging_identity_unavailable'},503)
  } catch { return json({error:'staging_identity_unavailable'},503) }

  const path = new URL(request.url).pathname
  const otp = path === '/auth/login/otp/request' || path === '/auth/login/otp/verify'
  const refresh = path === '/auth/refresh'
  const logout = path === '/auth/logout'
  const verify = path === '/auth/verify'
  if (!(verify && request.method === 'GET') && !((otp || refresh || logout) && request.method === 'POST'))
    return json({error:'not_found'},404)

  let body: Record<string,unknown> | null = null
  if (!verify) {
    body = await readBoundedJsonObject(request,2048)
    if (!body) return json({error:'invalid_request'},400)
    if (otp && (typeof body.email !== 'string' || body.email.trim().toLowerCase() !== email))
      return path.endsWith('/request') ? json(GENERIC_OTP,202) : json({error:'invalid_or_expired_sign_in_code'},401)
    if ((refresh || logout) && (typeof body.refresh_token !== 'string' || body.refresh_token.length > 256 || !body.refresh_token))
      return json({error:'invalid_request'},400)
  }

  const headers = new Headers()
  headers.set('accept','application/json')
  if (body) headers.set('content-type','application/json')
  if (verify) headers.set('authorization',request.headers.get('authorization') ?? '')
  headers.set('cf-connecting-ip',request.headers.get('cf-connecting-ip') ?? 'unknown')
  const call = (route: string, method: string, payload?: Record<string,unknown>) => oid.fetch(new Request('https://oid-staging.invalid'+route,{
    method,headers, ...(payload ? {body:JSON.stringify(payload)} : {}),
  }), {
    ...env,
    RESEND_API_KEY: undefined,
    EMAIL: undefined,
    OTYA_EMAIL_TRANSPORT: {
      async send(message: Parameters<typeof sendResendEmail>[1]) {
        if (message.to.length !== 1 || message.to[0].trim().toLowerCase() !== email)
          throw new Error('staging_recipient_denied')
        return sendResendEmail(emailKey,{...message,subject:'[Atlas staging] '+message.subject,skipTemplate:true})
      },
    },
  })
  try {
    // Before revoking a token, confirm it belongs to the staging dashboard
    // identity. A token from another synthetic fixture is never accepted here.
    const response = await call(logout ? '/auth/refresh' : path, request.method,body ?? undefined)
    if (!response.ok || path.endsWith('/request')) return response
    const data = await response.clone().json() as {user_id?:string,email?:string,email_verified?:boolean,user?:{id?:string,email?:string}}
    const valid = verify
      ? data.user_id === DASHBOARD_OWNER_ID && data.email?.trim().toLowerCase() === email && data.email_verified === true
      : data.user?.id === DASHBOARD_OWNER_ID && data.user.email?.trim().toLowerCase() === email
    if (!valid) return json({error:'invalid_or_expired_session'},401)
    if (logout) return call(path,'POST',body ?? undefined)
    return response
  } catch {return json({error:'staging_identity_unavailable'},503)}
}

const staging = {
  async fetch(request: Request, env: StagingEnv): Promise<Response> {
    if (request.headers.has('x-oid-staging-dashboard-token')) return dashboardAuth(request, env)
    if (!(await authorized(request, env))) return json({ error: 'not_found' }, 404)
    const path = new URL(request.url).pathname
    if (path === '/health' && request.method === 'GET') {
      try {
        const row = await env.AUTH_DB?.prepare(
          "SELECT COUNT(*) AS count FROM sqlite_master WHERE name IN ('user_consents','consent_events','idx_consent_events_user_date')",
        ).first<{ count: number }>()
        const ready = row?.count === 3
        return json({ service: 'oid-staging', ready }, ready ? 200 : 503)
      } catch {
        return json({ service: 'oid-staging', ready: false }, 503)
      }
    }
    // The first rehearsal intentionally excludes email/SMS, external identity,
    // account deletion and other provider operations. Expand only with mocks
    // and explicit staging acceptance tests; never bind production credentials.
    const allowed = (path === '/auth/consent' && ['GET', 'PATCH'].includes(request.method))
      || (path === '/auth/verify' && request.method === 'GET')
    if (!allowed) return json({ error: 'not_found' }, 404)
    return oid.fetch(request, env)
  },
}


// One-shot, synthetic-only internal rehearsal. There is no public smoke endpoint.
// A short-lived operator marker in the dedicated staging KV must explicitly arm it.
async function runSmoke(env: StagingEnv): Promise<void> {
  const marker = await env.AUTH_KV.get('oid-staging:smoke:request')
  if (!marker) return
  let request: { nonce: string; expires: number }
  try { request = JSON.parse(marker) } catch { return }
  if (!/^[a-f0-9]{32}$/.test(request.nonce) || !Number.isSafeInteger(request.expires) ||
      request.expires < Date.now() || request.expires > Date.now() + 15 * 60 * 1000) return
  const resultKey = 'oid-staging:smoke:result:' + request.nonce
  if (await env.AUTH_KV.get(resultKey)) return
  const checks: string[] = []
  function require(condition: boolean, name: string): void {
    if (!condition) throw new Error(name)
    checks.push(name)
  }
  try {
    const rows = await env.AUTH_DB?.prepare(
      "SELECT id, email FROM users WHERE id IN ('oid-fixture-2','oid-fixture-3') ORDER BY id"
    ).all<{ id: string; email: string }>()
    require(rows?.results?.length === 2 &&
      rows.results[0].email === 'fixture-2@example.test' &&
      rows.results[1].email === 'fixture-3@example.test', 'synthetic_accounts_only')
    const now = Math.floor(Date.now() / 1000)
    const token = (id: string, email: string) =>
      signJwt({ sub: id, email, iat: now, exp: now + 120 }, env.AUTH_JWT_SECRET)
    const a = await token('oid-fixture-2', 'fixture-2@example.test')
    const b = await token('oid-fixture-3', 'fixture-3@example.test')
    const call = (path: string, method = 'GET', jwt = a, body?: object, gate = true) =>
      staging.fetch(new Request('https://oid-staging.invalid' + path, {
        method,
        headers: {
          ...(gate ? { 'x-oid-staging-token': env.OID_STAGING_ACCESS_TOKEN ?? '' } : {}),
          Authorization: 'Bearer ' + jwt,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }), env)
    require((await call('/health','GET',a,undefined,false)).status === 404, 'unauthorized_gate')
    require((await call('/health')).status === 200, 'live_d1_ready')
    require((await call('/auth/login/otp/request','POST')).status === 404, 'provider_route_blocked')
    require((await call('/auth/consent','GET','invalid')).status === 401, 'invalid_jwt')
    require((await call('/auth/consent','PATCH',a,{terms_accepted:true,terms_version:'invalid'})).status === 409, 'policy_version_guard')
    const changed = await call('/auth/consent','PATCH',a,{marketing_consent:true})
    const change = await changed.json() as { consent?: { marketing_consent?: number } }
    require(changed.status === 200 && change.consent?.marketing_consent === 1, 'consent_opt_in')
    const separate = await call('/auth/consent','GET',b)
    const isolated = await separate.json() as { consent?: { marketing_consent?: number } }
    require(separate.status === 200 && isolated.consent?.marketing_consent === 0, 'account_isolation')
    const withdrawn = await call('/auth/consent','PATCH',a,{marketing_consent:false})
    const final = await withdrawn.json() as { consent?: { marketing_consent?: number }; history?: { action?: string }[] }
    require(withdrawn.status === 200 && final.consent?.marketing_consent === 0 &&
      final.history?.some(event => event.action === 'withdrawn') === true, 'consent_withdrawal')
    await env.AUTH_KV.put(resultKey, JSON.stringify({ ok: true, checks, completedAt: new Date().toISOString() }), { expirationTtl: 86400 })
  } catch {
    // Do not persist raw error content, bearer tokens, or account information.
    await env.AUTH_KV.put(resultKey, JSON.stringify({ ok: false, checks, completedAt: new Date().toISOString() }), { expirationTtl: 86400 })
  }
}

export default {
  ...staging,
  async scheduled(_controller: unknown, env: StagingEnv): Promise<void> {
    await runSmoke(env)
  },
}
