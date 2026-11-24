import { NextRequest, NextResponse } from 'next/server'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { isAllowedOpointProxyRequest, opointUpstreamPath } from '@/lib/opoint-proxy-policy.mjs'

export const dynamic = 'force-dynamic'

const ACCESS_COOKIE = '__Host-otya_access'
const REFRESH_COOKIE = '__Host-otya_refresh'
const LEGACY_ACCESS_COOKIE = '__Secure-otya_access'
const LEGACY_REFRESH_COOKIE = '__Secure-otya_refresh'
const LEGACY_COOKIE_DOMAIN = '.otya.site'
const ACCESS_MAX_AGE = 15 * 60
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60
const MAX_BODY_BYTES = 64 * 1024

type ServiceBinding = { fetch(request: Request): Promise<Response> }
type RateLimiter = { limit(input: { key: string }): Promise<{ success: boolean }> }
const WRITE_RATE_LIMIT_WINDOW_SECONDS = 60
type RefreshResult = { accessToken: string; refreshToken?: string }

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  }
}

function clearLegacySessionCookies(response: NextResponse) {
  const legacyOptions = {
    httpOnly: true,
    secure: true,
    sameSite: 'lax' as const,
    domain: LEGACY_COOKIE_DOMAIN,
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  }
  response.cookies.set(LEGACY_ACCESS_COOKIE, '', legacyOptions)
  response.cookies.set(LEGACY_REFRESH_COOKIE, '', legacyOptions)
}

function json(data: unknown, status: number, extraHeaders: Record<string, string> = {}) {
  const response = NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  })
  clearLegacySessionCookies(response)
  return response
}

async function bindings() {
  const { env } = await getCloudflareContext({ async: true })
  const values = env as Record<string, unknown>
  return {
    auth: values.AUTH as ServiceBinding | undefined,
    point: values.OPOINT_API as ServiceBinding | undefined,
    rateLimiter: values.RATE_LIMITER as RateLimiter | undefined,
  }
}

async function refreshSession(auth: ServiceBinding, request: NextRequest): Promise<RefreshResult | null> {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value ?? ''
  if (!refreshToken) return null
  try {
    const response = await auth.fetch(new Request('https://auth/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
      signal: AbortSignal.timeout(8000),
    }))
    if (!response.ok) return null
    const data = await response.json().catch(() => ({})) as Record<string, unknown>
    const accessToken = typeof data.access_token === 'string' ? data.access_token : ''
    const rotatedRefresh = typeof data.refresh_token === 'string' ? data.refresh_token : ''
    return accessToken ? { accessToken, ...(rotatedRefresh ? { refreshToken: rotatedRefresh } : {}) } : null
  } catch {
    return null
  }
}

function updateCookies(response: NextResponse, tokens: RefreshResult) {
  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, cookieOptions(ACCESS_MAX_AGE))
  if (tokens.refreshToken) response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(REFRESH_MAX_AGE))
  clearLegacySessionCookies(response)
}

function clearCookies(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE, '', { ...cookieOptions(0), expires: new Date(0) })
  response.cookies.set(REFRESH_COOKIE, '', { ...cookieOptions(0), expires: new Date(0) })
  clearLegacySessionCookies(response)
}

async function forward(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  try {
    const { path } = await context.params
    const upstreamPath = opointUpstreamPath(Array.isArray(path) ? path : [])
    if (!upstreamPath) return json({ error: 'A valid Opoint API path is required.' }, 400)

    const url = new URL(request.url)
    if (!isAllowedOpointProxyRequest({
      method: request.method,
      origin: request.headers.get('origin'),
      requestOrigin: url.origin,
      secFetchSite: request.headers.get('sec-fetch-site'),
    })) {
      return NextResponse.json(
        { error: 'This Opoint request must come from the same origin.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } },
      )
    }

    if (request.method !== 'GET'
      && request.headers.get('content-length')
      && Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
      return json({ error: 'Request body is too large.' }, 413)
    }

    const { auth, point, rateLimiter } = await bindings()
    if (!auth?.fetch || !point?.fetch) {
      return json({ error: 'Opoint services are temporarily unavailable.' }, 503)
    }

    // Keep reads responsive, but rate-limit all state-changing Opoint calls at the public edge.
    if (request.method !== 'GET') {
      if (!rateLimiter?.limit) {
        return json({ error: 'Opoint write protection is temporarily unavailable.' }, 503)
      }
      const clientIp = request.headers.get('CF-Connecting-IP')?.trim() || 'unknown'
      try {
        const limit = await rateLimiter.limit({ key: `opoint-write:${clientIp}` })
        if (!limit.success) {
          return json(
            { error: 'Too many Opoint changes. Please try again shortly.' },
            429,
            { 'Retry-After': String(WRITE_RATE_LIMIT_WINDOW_SECONDS) },
          )
        }
      } catch {
        return json({ error: 'Opoint write protection is temporarily unavailable.' }, 503)
      }
    }

    let accessToken = request.cookies.get(ACCESS_COOKIE)?.value ?? ''
    let refreshed: RefreshResult | null = null
    if (!accessToken) {
      refreshed = await refreshSession(auth, request)
      accessToken = refreshed?.accessToken ?? ''
    }
    if (!accessToken) {
      const response = json({ error: 'Sign in to your Otya account to access Opoint.' }, 401)
      clearCookies(response)
      return response
    }

    const method = request.method.toUpperCase()
    let body: ArrayBuffer | undefined
    if (method !== 'GET') {
      body = await request.arrayBuffer()
      if (body.byteLength > MAX_BODY_BYTES) return json({ error: 'Request body is too large.' }, 413)
    }

    const target = new URL(upstreamPath + url.search, 'https://opoint-api')
    const callPoint = (token: string) => {
      const headers = new Headers({ Accept: 'application/json', Authorization: `Bearer ${token}` })
      const contentType = request.headers.get('content-type')
      if (contentType) headers.set('Content-Type', contentType)
      const idempotencyKey = request.headers.get('idempotency-key')
      if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey)
      return point.fetch(new Request(target, {
        method,
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
      }))
    }

    let upstream = await callPoint(accessToken)
    if (upstream.status === 401 && !refreshed) {
      refreshed = await refreshSession(auth, request)
      if (refreshed) {
        accessToken = refreshed.accessToken
        upstream = await callPoint(accessToken)
      }
    }

    const headers = new Headers()
    for (const name of ['content-type', 'retry-after', 'x-request-id']) {
      const value = upstream.headers.get(name)
      if (value) headers.set(name, value)
    }
    headers.set('Cache-Control', 'private, no-store')
    headers.set('X-Content-Type-Options', 'nosniff')
    const response = new NextResponse(upstream.body, { status: upstream.status, headers })
    if (refreshed) updateCookies(response, refreshed)
    else clearLegacySessionCookies(response)
    if (upstream.status === 401) clearCookies(response)
    return response
  } catch (error) {
    console.error('[opoint-gateway]', (error as Error)?.message)
    return json({ error: 'Opoint is temporarily unavailable.' }, 503)
  }
}

export const GET = forward
export const POST = forward
export const PATCH = forward
