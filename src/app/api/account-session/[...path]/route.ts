import { NextRequest, NextResponse } from 'next/server'
import { getCloudflareContext } from '@opennextjs/cloudflare'

import { resolveStaffWebAccess } from '@/lib/staff-web-policy.mjs'
import { adminEmails } from '@/lib/admin_auth'
import { verifyTurnstileToken } from '@/lib/turnstile'
import { isAllowedSameOriginBrowserRequest } from '@/lib/browser-origin-policy.mjs'

export const dynamic = 'force-dynamic'

const ACCESS_COOKIE = '__Host-otya_access'
const REFRESH_COOKIE = '__Host-otya_refresh'
const LEGACY_ACCESS_COOKIE = '__Secure-otya_access'
const LEGACY_REFRESH_COOKIE = '__Secure-otya_refresh'
const LEGACY_COOKIE_DOMAIN = '.otya.site'
const ACCESS_MAX_AGE = 15 * 60
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60
const TURNSTILE_PROTECTED_AUTH = new Set([
  'login',
  'register',
  'google',
  'forgot-password',
  'reset-password',
  'login/otp/request',
  'login/otp/verify',
])

type AuthBinding = { fetch(request: Request): Promise<Response> }
type JsonRecord = Record<string, unknown>

function jsonRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
}

function safePath(parts: string[]): string {
  return parts.filter(Boolean).map(part => encodeURIComponent(part)).join('/')
}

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

function clearSessionCookies(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE, '', { ...cookieOptions(0), expires: new Date(0) })
  response.cookies.set(REFRESH_COOKIE, '', { ...cookieOptions(0), expires: new Date(0) })
  clearLegacySessionCookies(response)
}

function sessionJson(data: unknown, init?: ResponseInit) {
  const response = NextResponse.json(data, init)
  clearLegacySessionCookies(response)
  return response
}

function setSessionCookies(response: NextResponse, accessToken: string, refreshToken?: string) {
  response.cookies.set(ACCESS_COOKIE, accessToken, cookieOptions(ACCESS_MAX_AGE))
  if (refreshToken) response.cookies.set(REFRESH_COOKIE, refreshToken, cookieOptions(REFRESH_MAX_AGE))
  clearLegacySessionCookies(response)
}

async function getAuthBinding() {
  const { env } = await getCloudflareContext({ async: true })
  return (env as Record<string, unknown>).AUTH as AuthBinding | undefined
}

async function authFetch(auth: AuthBinding, path: string, request: NextRequest, options: { accessToken?: string; body?: ArrayBuffer | string; method?: string; sessionRefreshToken?: string } = {}) {
  const sourceUrl = new URL(request.url)
  const target = new URL(`https://auth/auth/${path}`)
  target.search = sourceUrl.search
  const headers = new Headers()
  const contentType = request.headers.get('content-type')
  if (contentType) headers.set('Content-Type', contentType)
  headers.set('Accept', 'application/json')
  headers.set('X-Forwarded-Host', sourceUrl.host)
  headers.set('X-Forwarded-Proto', 'https')
  if (options.accessToken) headers.set('Authorization', `Bearer ${options.accessToken}`)
  if (path.startsWith('mcp/')) {
    headers.set('x-otya-service', 'oend')
    const sessionRefresh = options.sessionRefreshToken ?? request.cookies.get(REFRESH_COOKIE)?.value ?? ''
    if (sessionRefresh) headers.set('x-otya-session-refresh', sessionRefresh)
  }
  const method = options.method ?? request.method
  const init: RequestInit = { method, headers, redirect: 'manual' }
  if (method !== 'GET' && method !== 'HEAD' && options.body !== undefined) init.body = options.body
  return auth.fetch(new Request(target.toString(), init))
}

async function decode(upstream: Response): Promise<JsonRecord> {
  try { return jsonRecord(await upstream.json()) } catch { return {} }
}

function sanitizedAuthPayload(data: JsonRecord) {
  const result: JsonRecord = { ...data }
  delete result.access_token
  delete result.refresh_token
  return result
}

function securityFailure(result: Exclude<Awaited<ReturnType<typeof verifyTurnstileToken>>, { ok: true }>) {
  return sessionJson(
    { error: result.error, code: result.code },
    {
      status: result.status,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  )
}

async function protectedBrowserBody(request: NextRequest, suffix: string): Promise<string | ArrayBuffer | NextResponse | undefined> {
  if (request.method === 'GET' || request.method === 'HEAD') return undefined
  if (!TURNSTILE_PROTECTED_AUTH.has(suffix)) return request.arrayBuffer()

  let body: JsonRecord
  try {
    body = jsonRecord(await request.json())
  } catch {
    return sessionJson(
      { error: 'Invalid authentication request.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const verification = await verifyTurnstileToken(body.turnstile_token, request)
  if (!verification.ok) return securityFailure(verification)

  delete body.turnstile_token
  // Existing Google accounts may sign in, but this browser proxy must never
  // forward legal acceptance for creation of a new public customer identity.
  if (suffix === 'google') {
    for (const key of ['terms_accepted', 'terms_version', 'privacy_accepted', 'privacy_version', 'marketing_consent']) delete body[key]
  }
  return JSON.stringify(body)
}

async function refreshBrowserSession(auth: AuthBinding, request: NextRequest): Promise<{ accessToken: string; refreshToken?: string } | null> {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value
  if (!refreshToken) return null
  const upstream = await auth.fetch(new Request('https://auth/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  }))
  if (!upstream.ok) return null
  const data = await decode(upstream)
  const accessToken = typeof data.access_token === 'string' ? data.access_token : ''
  const rotatedRefresh = typeof data.refresh_token === 'string' ? data.refresh_token : undefined
  return accessToken ? { accessToken, refreshToken: rotatedRefresh } : null
}

async function staffAccess(user: unknown, accessToken: string) {
  const { env } = await getCloudflareContext({ async: true })
  const bindings = env as Record<string, unknown>
  return resolveStaffWebAccess({
    user, ownerEmails: adminEmails(bindings),
    point: bindings.OPOINT_API as AuthBinding | undefined, accessToken,
  })
}

async function staffTokenAllowed(auth: AuthBinding, accessToken: string) {
  try {
    const profile = await auth.fetch(new Request('https://auth/auth/account', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    }))
    return profile.ok && Boolean(await staffAccess((await decode(profile)).user, accessToken))
  } catch { return false }
}

async function denyStaffSession(auth: AuthBinding, refreshToken?: string) {
  if (refreshToken) {
    try {
      await auth.fetch(new Request('https://auth/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      }))
    } catch {}
  }
  const response = sessionJson({ error: 'This private workspace is for authorized Otya staff only.', code: 'STAFF_ACCESS_REQUIRED' }, {
    status: 403, headers: { 'Cache-Control': 'private, no-store' },
  })
  clearSessionCookies(response)
  return response
}

async function proxyBrowserAccount(request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<Response> {
  if (!isAllowedSameOriginBrowserRequest({
    method: request.method,
    origin: request.headers.get('origin'),
    requestOrigin: new URL(request.url).origin,
    secFetchSite: request.headers.get('sec-fetch-site'),
  })) {
    return NextResponse.json(
      { error: 'This account-session request must come from the same origin.' },
      { status: 403, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } },
    )
  }

  const auth = await getAuthBinding()
  if (!auth) return sessionJson({ error: 'Authentication service unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })

  const { path } = await context.params
  const parts = Array.isArray(path) ? path : []
  const suffix = safePath(parts)
  if (!suffix) return sessionJson({ error: 'Account route is required' }, { status: 400 })

  const first = parts[0] ?? ''
  // Only the exact staff sign-in endpoints create a browser session.
  // Nested routes such as google/link are protected account actions and must
  // receive the current OTYA access token rather than being treated as sign-in.
  if (suffix === 'register') return sessionJson({ error: 'Customer registration belongs in the Otya Android application.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
  const sessionCreatingEntry = ['login', 'google', 'login/otp/verify'].includes(suffix)
  const publicAction = ['forgot-password', 'reset-password'].includes(first) || suffix === 'login/otp/request'
  const isLogout = first === 'logout'
  const isSessionProbe = first === 'session'
  const isWorkspaceProbe = suffix === 'workspace-access'
  if (isWorkspaceProbe && request.method !== 'GET') return sessionJson({ error: 'Method not allowed' }, { status: 405, headers: { 'Cache-Control': 'no-store' } })

  if (isSessionProbe || isWorkspaceProbe) {
    let accessToken = request.cookies.get(ACCESS_COOKIE)?.value ?? ''
    let refreshed: { accessToken: string; refreshToken?: string } | null = null
    if (!accessToken) {
      refreshed = await refreshBrowserSession(auth, request)
      accessToken = refreshed?.accessToken ?? ''
    }
    if (!accessToken) {
      const response = sessionJson({ ok: true, authenticated: false })
      clearSessionCookies(response)
      return response
    }
    let upstream = await auth.fetch(new Request('https://auth/auth/account', { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } }))
    if (upstream.status === 401 || upstream.status === 403) {
      refreshed = await refreshBrowserSession(auth, request)
      if (!refreshed) {
        const response = sessionJson({ ok: true, authenticated: false })
        clearSessionCookies(response)
        return response
      }
      accessToken = refreshed.accessToken
      upstream = await auth.fetch(new Request('https://auth/auth/account', { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } }))
    }
    if (!upstream.ok) {
      const data = await decode(upstream)
      return sessionJson({ ok: false, error: data.error || 'Could not verify OTYA account session' }, { status: upstream.status })
    }
    const data = await decode(upstream)
    const workspace = await staffAccess(data.user, accessToken)
    if (!workspace) return denyStaffSession(auth)
    if (isWorkspaceProbe) {
      const response = sessionJson({ ok: true, authenticated: true, workspace }, { headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } })
      setSessionCookies(response, accessToken, refreshed?.refreshToken)
      return response
    }
    const response = sessionJson({ ok: true, authenticated: true, ...data })
    setSessionCookies(response, accessToken, refreshed?.refreshToken)
    return response
  }

  const requestBody = await protectedBrowserBody(request, suffix)
  if (requestBody instanceof NextResponse) return requestBody

  if (publicAction) {
    const upstream = await authFetch(auth, suffix, request, { body: requestBody })
    const data = await decode(upstream)
    const response = sessionJson(data, { status: upstream.status })
    response.headers.set('Cache-Control', 'no-store')
    return response
  }

  if (sessionCreatingEntry) {
    const upstream = await authFetch(auth, suffix, request, { body: requestBody })
    const data = await decode(upstream)
    if (!upstream.ok) return sessionJson(data, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } })
    const accessToken = typeof data.access_token === 'string' ? data.access_token : ''
    const refreshToken = typeof data.refresh_token === 'string' ? data.refresh_token : ''
    if (!accessToken || !refreshToken) return sessionJson({ error: 'Authentication service did not create a complete session' }, { status: 502, headers: { 'Cache-Control': 'no-store' } })
    if (!await staffAccess(data.user, accessToken)) return denyStaffSession(auth, refreshToken)
    const response = sessionJson(sanitizedAuthPayload(data), { status: upstream.status })
    setSessionCookies(response, accessToken, refreshToken)
    response.headers.set('Cache-Control', 'no-store')
    return response
  }

  if (isLogout) {
    const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value ?? ''
    if (refreshToken) {
      try {
        await auth.fetch(new Request('https://auth/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: refreshToken }) }))
      } catch {}
    }
    const response = sessionJson({ ok: true })
    clearSessionCookies(response)
    return response
  }

  let accessToken = request.cookies.get(ACCESS_COOKIE)?.value ?? ''
  let refreshed: { accessToken: string; refreshToken?: string } | null = null
  if (!accessToken) {
    refreshed = await refreshBrowserSession(auth, request)
    accessToken = refreshed?.accessToken ?? ''
  }
  if (!accessToken) {
    const response = sessionJson({ error: 'Authentication required' }, { status: 401 })
    clearSessionCookies(response)
    return response
  }

  if (!await staffTokenAllowed(auth, accessToken)) return denyStaffSession(auth)
  let upstream = await authFetch(auth, suffix, request, {
    accessToken,
    body: requestBody,
    sessionRefreshToken: request.cookies.get(REFRESH_COOKIE)?.value ?? '',
  })
  if (upstream.status === 401 || upstream.status === 403) {
    refreshed = await refreshBrowserSession(auth, request)
    if (refreshed) {
      accessToken = refreshed.accessToken
      if (!await staffTokenAllowed(auth, accessToken)) return denyStaffSession(auth)
      upstream = await authFetch(auth, suffix, request, {
        accessToken,
        body: requestBody,
        sessionRefreshToken: refreshed.refreshToken ?? request.cookies.get(REFRESH_COOKIE)?.value ?? '',
      })
    }
  }
  const data = await decode(upstream)
  const response = sessionJson(data, { status: upstream.status })
  if (refreshed) setSessionCookies(response, accessToken, refreshed.refreshToken)
  if (data.sign_in_again === true) clearSessionCookies(response)
  if (upstream.status === 401 || upstream.status === 403) clearSessionCookies(response)
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  return response
}

export const GET = proxyBrowserAccount
export const POST = proxyBrowserAccount
export const PATCH = proxyBrowserAccount
export const DELETE = proxyBrowserAccount
export const OPTIONS = proxyBrowserAccount