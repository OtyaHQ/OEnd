import oid from './production-entrypoint-miniapp'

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

export default {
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
    if (!allowed) return json({ error: 'not_found' }, 404)
    return oid.fetch(request, env)
  },
}
