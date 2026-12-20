import { NextRequest, NextResponse } from 'next/server'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { isAllowedSameOriginBrowserRequest } from '@/lib/browser-origin-policy.mjs'

export const dynamic = 'force-dynamic'

const ACCESS_COOKIE = '__Host-otya_access'
const REFRESH_COOKIE = '__Host-otya_refresh'
const LEGACY_ACCESS_COOKIE = '__Secure-otya_access'
const LEGACY_REFRESH_COOKIE = '__Secure-otya_refresh'
const LEGACY_COOKIE_DOMAIN = '.otya.site'
const ACCESS_MAX_AGE = 15 * 60
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60

type AuthBinding = { fetch(request: Request): Promise<Response> }
type SessionTokens = { accessToken: string; refreshToken: string }

function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, private, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function clearLegacyCookies(response: NextResponse) {
  const options = {
    httpOnly: true,
    secure: true,
    sameSite: 'lax' as const,
    domain: LEGACY_COOKIE_DOMAIN,
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  }
  response.cookies.set(LEGACY_ACCESS_COOKIE, '', options)
  response.cookies.set(LEGACY_REFRESH_COOKIE, '', options)
}

function clearSessionCookies(response: NextResponse) {
  response.cookies.set(ACCESS_COOKIE, '', {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0, expires: new Date(0),
  })
  response.cookies.set(REFRESH_COOKIE, '', {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0, expires: new Date(0),
  })
  clearLegacyCookies(response)
}

function setSessionCookies(response: NextResponse, tokens: SessionTokens) {
  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: ACCESS_MAX_AGE,
  })
  if (tokens.refreshToken) {
    response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
      httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: REFRESH_MAX_AGE,
    })
  }
  clearLegacyCookies(response)
}

async function getAuthBinding(): Promise<AuthBinding | undefined> {
  const { env } = await getCloudflareContext({ async: true })
  return (env as Record<string, unknown>).AUTH as AuthBinding | undefined
}

async function decode(response: Response): Promise<Record<string, unknown>> {
  try {
    const value = await response.json()
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

async function accountSessionIsValid(auth: AuthBinding, accessToken: string): Promise<boolean> {
  try {
    const probe = await auth.fetch(new Request('https://oid/auth/account', {
      headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    }))
    try { await probe.body?.cancel() } catch {}
    return probe.ok
  } catch {
    return false
  }
}

async function refreshAccountSession(auth: AuthBinding, refreshToken: string): Promise<SessionTokens | null> {
  try {
    const upstream = await auth.fetch(new Request('https://oid/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
      signal: AbortSignal.timeout(5000),
    }))
    if (!upstream.ok) return null
    const data = await decode(upstream)
    const accessToken = typeof data.access_token === 'string' ? data.access_token : ''
    const rotatedRefresh = typeof data.refresh_token === 'string' ? data.refresh_token : refreshToken
    if (!accessToken || !rotatedRefresh || !await accountSessionIsValid(auth, accessToken)) return null
    return { accessToken, refreshToken: rotatedRefresh }
  } catch {
    return null
  }
}

async function activeSession(auth: AuthBinding, request: NextRequest): Promise<SessionTokens | null> {
  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value || ''
  const existingRefresh = request.cookies.get(REFRESH_COOKIE)?.value || ''
  if (accessToken && existingRefresh && await accountSessionIsValid(auth, accessToken)) {
    return { accessToken, refreshToken: existingRefresh }
  }
  if (!existingRefresh) return null
  return refreshAccountSession(auth, existingRefresh)
}

function sameOrigin(request: NextRequest): boolean {
  return isAllowedSameOriginBrowserRequest({
    method: request.method,
    origin: request.headers.get('origin'),
    requestOrigin: new URL(request.url).origin,
    secFetchSite: request.headers.get('sec-fetch-site'),
  })
}

async function oidConsentRequest(
  auth: AuthBinding,
  tokens: SessionTokens,
  path: 'context' | 'respond',
  method: 'GET' | 'POST',
  body?: string,
  requestId?: string,
): Promise<Response> {
  const url = new URL('https://oid/auth/mcp/consent/' + path)
  if (requestId) url.searchParams.set('request_id', requestId)
  const headers = new Headers({
    Authorization: 'Bearer ' + tokens.accessToken,
    Accept: 'application/json',
    'x-otya-service': 'oend',
    'x-otya-session-refresh': tokens.refreshToken,
  })
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  return auth.fetch(new Request(url, {
    method,
    headers,
    body,
    redirect: 'manual',
    signal: AbortSignal.timeout(7000),
  }))
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return json({ error: 'same_origin_required' }, 403)
  const requestId = new URL(request.url).searchParams.get('request_id') || ''
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(requestId)) return json({ error: 'invalid_request' }, 400)

  const auth = await getAuthBinding()
  if (!auth) return json({ error: 'authentication_service_unavailable' }, 503)
  const tokens = await activeSession(auth, request)
  if (!tokens) {
    const result = json({ error: 'authentication_required' }, 401)
    clearSessionCookies(result)
    return result
  }

  let upstream: Response
  try {
    upstream = await oidConsentRequest(auth, tokens, 'context', 'GET', undefined, requestId)
  } catch {
    return json({ error: 'consent_service_unavailable' }, 503)
  }
  const data = await decode(upstream)
  const result = json(data, upstream.status)
  if (upstream.status === 401 || upstream.status === 403) clearSessionCookies(result)
  else if (tokens.refreshToken) setSessionCookies(result, tokens)
  else clearLegacyCookies(result)
  return result
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameOrigin(request)) return json({ error: 'same_origin_required' }, 403)
  const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json') return json({ error: 'invalid_content_type' }, 415)

  let raw: string
  let body: Record<string, unknown>
  try {
    raw = await request.text()
    if (new TextEncoder().encode(raw).byteLength > 2048) return json({ error: 'request_too_large' }, 413)
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'invalid_request' }, 400)
    body = parsed as Record<string, unknown>
  } catch {
    return json({ error: 'invalid_request' }, 400)
  }
  if (Object.keys(body).some(key => !['request_id', 'decision'].includes(key))
    || typeof body.request_id !== 'string'
    || !/^[A-Za-z0-9_-]{32,128}$/.test(body.request_id)
    || !['approve', 'deny'].includes(String(body.decision))) {
    return json({ error: 'invalid_request' }, 400)
  }

  const auth = await getAuthBinding()
  if (!auth) return json({ error: 'authentication_service_unavailable' }, 503)
  const tokens = await activeSession(auth, request)
  if (!tokens) {
    const result = json({ error: 'authentication_required' }, 401)
    clearSessionCookies(result)
    return result
  }

  let upstream: Response
  try {
    upstream = await oidConsentRequest(auth, tokens, 'respond', 'POST', JSON.stringify({
      request_id: body.request_id,
      decision: body.decision,
    }))
  } catch {
    return json({ error: 'consent_service_unavailable' }, 503)
  }
  const data = await decode(upstream)
  const result = json(data, upstream.status)
  if (upstream.status === 401 || upstream.status === 403) clearSessionCookies(result)
  else if (tokens.refreshToken) setSessionCookies(result, tokens)
  else clearLegacyCookies(result)
  return result
}
