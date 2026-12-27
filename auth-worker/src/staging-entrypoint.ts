import oid from './production-entrypoint-miniapp'
import { signJwt } from './crypto'

type StagingEnv = Parameters<typeof oid.fetch>[1] & {
  OID_STAGING_ACCESS_TOKEN?: string
}

async function authorized(request: Request, env: StagingEnv): Promise<boolean> {
  const provided = request.headers.get('x-oid-staging-token') ?? ''
  const expected = env.OID_STAGING_ACCESS_TOKEN ?? ''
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

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}

const staging = {
  async fetch(request: Request, env: StagingEnv): Promise<Response> {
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
      || (path === '/auth/appwrite/session' && request.method === 'POST')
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

