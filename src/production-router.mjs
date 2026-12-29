import openNextWorker from '../.open-next/worker.js'
import backendWorker from './telegram-entrypoint.mjs'
import { handleTogetherControl } from './together-control.mjs'
import { handleGuestReceiptPortal } from './lib/guest-receipt-portal.mjs'
import { dispatchVersionedApiRequest } from './lib/api-gateway.mjs'
import { handleOtyaMcpAuthorizationServerMetadataRequest, handleOtyaMcpMetadataRequest, handleOtyaMcpRequest } from './lib/mcp/otya-mcp.mjs'
import { isPublicClientDownloadPage, isPublicLegacyMediaPage, isRetiredMediaPath, retiredMediaResponse } from './lib/retired-media.mjs'
import { isSensitiveArtifactProbePath } from './lib/sensitive-artifact-probe.mjs'
import { applyPrivateWebPolicy, privateSpaceRobotsResponse } from './lib/private-web-policy.mjs'
export { OtyaReleaseWorkflow } from './telegram-entrypoint.mjs'

const APP_HOST = 'otya.site'
const API_HOST = 'api.otya.site'
const DOCS_HOST = 'docs.otya.site' // compatibility hostname; redirects to /docs on the apex
const STATUS_HOST = 'status.otya.site' // compatibility hostname; redirects to /status on the apex
const SPACE_HOST = 'space.otya.site' // isolated account/session surface

const CANONICAL_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://accounts.google.com https://challenges.cloudflare.com https://pagead2.googlesyndication.com https://partner.googleadservices.com https://tpc.googlesyndication.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://challenges.cloudflare.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https: https://pagead2.googlesyndication.com",
  "connect-src 'self' https://otya.site https://space.otya.site https://accounts.google.com https://challenges.cloudflare.com https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://www.google-analytics.com",
  "frame-src https://accounts.google.com https://challenges.cloudflare.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ')

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

async function authenticateTogetherUser(request, env) {
  const authorization = request.headers.get('Authorization') || ''
  if (!authorization.startsWith('Bearer ') || !env.AUTH?.fetch) return null

  const controller = new AbortController()
  const deadline = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await env.AUTH.fetch(new Request('https://oid/auth/verify', {
      method: 'GET',
      headers: { Authorization: authorization },
      signal: controller.signal,
    }))
    const data = await response.json().catch(() => ({}))
    if (!response.ok || data?.ok !== true || !data?.user_id) return null
    return {
      id: String(data.user_id),
      email: typeof data.email === 'string' ? data.email.toLowerCase() : null,
    }
  } catch {
    return null
  } finally {
    clearTimeout(deadline)
  }
}

function redirectToHost(url, hostname, pathname, status = 302) {
  const target = new URL(url)
  target.protocol = 'https:'
  target.hostname = hostname
  target.pathname = pathname
  target.search = ''
  target.hash = ''
  return Response.redirect(target.toString(), status)
}

function isSharedAppAssetPath(pathname) {
  return pathname.startsWith('/_next/')
    || pathname === '/favicon.ico'
    || pathname === '/robots.txt'
    || /\.(?:svg|png|webp|jpg|jpeg|gif|ico|css|js|woff2?)$/i.test(pathname)
}

function isSpaceSurfacePath(pathname) {
  return pathname === '/space'
    || pathname === '/space/'
    || pathname === '/account'
    || pathname.startsWith('/account/')
    || pathname === '/admin'
    || pathname.startsWith('/admin/')
    || pathname === '/sign-in'
    || pathname === '/sign-in/'
    || pathname === '/mcp/consent'
    || pathname === '/developer-connections'
    || pathname.startsWith('/api/')
    || isSharedAppAssetPath(pathname)
}

// Public Otya IDs are intentionally human-friendly and safe to display.
// Internal users.id values, provider subjects, emails and auth tokens never
// belong in the browser path.
function matchSpaceConsoleRoute(pathname) {
  const parts = pathname.split('/').filter(Boolean)
  if (parts[0] !== 'u' || !/^(?:3id\d{5}|2IS\d{8})$/i.test(parts[1] || '')) return null

  const publicId = /^3id\d{5}$/i.test(parts[1]) ? parts[1].toLowerCase() : parts[1].toUpperCase()
  const section = parts.slice(2).join('/') || 'overview'
  const direct = new Map([
    ['overview', '/space/'],
    ['account', '/account/'],
    ['account/sign-in-methods', '/account/sign-in-methods/'],
    ['providers', '/account/sign-in-methods/'],
    ['security', '/account/security/'],
    ['devices', '/account/devices/'],
    ['storage', '/account/storage/'],
    ['activity', '/account/activity/'],
    ['notifications', '/account/notifications/'],
    ['settings', '/account/settings/'],
    ['o', '/admin/ai/'],
    ['admin', '/admin'],
  ])
  const target = direct.get(section)
  if (target) return { publicId, section, target }
  return { publicId, section: 'overview', target: '/space/', unknown: true }
}

function isCoreBackendRoute(pathname) {
  // The O service binding calls this credential-protected route privately.
  // It must bypass OpenNext and reach handleAiInternalRequest in the backend.
  return pathname.startsWith('/internal/ai/')
    || pathname === '/auth'
    || pathname.startsWith('/auth/')
    || pathname === '/api/ai'
    || pathname.startsWith('/api/ai/')
    || pathname.startsWith('/api/admin/ai/')
    || pathname === '/api/admin/release-workflow'
    || pathname === '/api/admin/release-workflow/status'
    || pathname === '/api/telegram/webhook'
    || pathname === '/api/admin/telegram/test'
    || pathname === '/api/admin/telegram/webhook'
    || pathname.startsWith('/api/telegram/')
}

function applyCanonicalBrowserPolicy(response) {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('text/html')) return response
  const headers = new Headers(response.headers)
  headers.set('Content-Security-Policy', CANONICAL_CSP)
  headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (url.hostname === APP_HOST && pathname === '/receipts') headers.set('Referrer-Policy', 'no-referrer')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  headers.set('Strict-Transport-Security', 'max-age=31536000')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

async function dispatchOpenNext(request, env, ctx) {
  return applyCanonicalBrowserPolicy(await openNextWorker.fetch(request, env, ctx))
}

async function dispatchSurface(request, url, env, ctx, pathname = url.pathname) {
  const target = new URL(url)
  target.protocol = 'https:'
  target.pathname = pathname
  const headers = new Headers(request.headers)
  headers.set('X-Forwarded-Host', url.hostname)
  headers.set('X-Forwarded-Proto', 'https')
  const init = { method: request.method, headers, redirect: 'manual' }
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body
  return dispatchOpenNext(new Request(target.toString(), init), env, ctx)
}

async function routeOtyaRequest(request, env, ctx) {
    const url = new URL(request.url)
    const host = url.hostname.toLowerCase()

    // Reject likely exposed backups and common secret/config discovery paths before OpenNext.
    // This keeps unsolicited artifact probes out of the expensive framework router.
    if (isSensitiveArtifactProbePath(url.pathname)) return json({ error: 'Not found' }, 404)

    // Only an exact public website page read redirects to Otya Client information.
    if (isPublicClientDownloadPage(request)) return redirectToHost(url, APP_HOST, '/apps/', 302)

    if (isRetiredMediaPath(url.pathname) && !isPublicLegacyMediaPage(request)) return retiredMediaResponse(request)

    // Canonical website origin: www, Docs and Status remain compatibility
    // hostnames but redirect permanently to paths on the apex.
    if (host === 'www.otya.site') return redirectToHost(url, APP_HOST, url.pathname, 308)
    if (host === DOCS_HOST) {
      const canonicalPath = url.pathname === '/' || url.pathname === '/docs' ? '/docs/' : url.pathname
      return redirectToHost(url, APP_HOST, canonicalPath, 308)
    }
    if (host === STATUS_HOST) {
      const canonicalPath = url.pathname === '/' || url.pathname === '/status' || url.pathname === '/status/' ? '/status/' : url.pathname
      return redirectToHost(url, APP_HOST, canonicalPath, 308)
    }

    // Guest receipt access is isolated from the public website and its analytics.
    if (host === APP_HOST && url.pathname === '/receipts') return handleGuestReceiptPortal(request, env)

    // Public MCP is a separately scoped OEnd capability. It must not be
    // routed through the product API gateway or the private Admin AI surface.
    if (host === API_HOST && url.pathname === '/.well-known/oauth-authorization-server') {
      return handleOtyaMcpAuthorizationServerMetadataRequest(request, env)
    }

    if (host === API_HOST && url.pathname === '/.well-known/oauth-protected-resource/mcp') {
      return handleOtyaMcpMetadataRequest(request, env)
    }

    if (host === API_HOST && url.pathname === '/mcp') {
      return handleOtyaMcpRequest(request, env)
    }

    // One versioned public API gateway; products are reached only by
    // private Cloudflare service bindings.
    if (host === API_HOST && (
      url.pathname === '/v1'
      || url.pathname.startsWith('/v1/')
      // Legacy Omy mobile paths are temporarily kept behind OEnd.
      // The compatibility alias forwards through the same private OMY binding.
      || url.pathname === '/omy-play'
      || url.pathname.startsWith('/omy-play/')
    )) {
      return dispatchVersionedApiRequest(request, env)
    }

    if (url.pathname.startsWith('/api/together/')) {
      if (!env.KV || !env.AUTH?.fetch) {
        return json({ error: 'Together control plane unavailable' }, 503)
      }
      const user = await authenticateTogetherUser(request, env)
      return handleTogetherControl(request, env, user)
    }

    if (isCoreBackendRoute(url.pathname)) return backendWorker.fetch(request, env, ctx)

    if (url.pathname === '/api/version' || url.pathname === '/api/version/') {
      url.pathname = '/latest'
      const headers = new Headers(request.headers)
      headers.set('X-OTYA-Version-Alias', 'api-version')
      return dispatchOpenNext(new Request(url, { method: request.method, headers }), env, ctx)
    }

    if (host === SPACE_HOST) {
      if (url.pathname === '/robots.txt' && (request.method === 'GET' || request.method === 'HEAD')) {
        return privateSpaceRobotsResponse(request.method)
      }
      // Public legal documents must remain available before account creation and sign-in.
      if ((request.method === 'GET' || request.method === 'HEAD') && /^\/(?:terms|privacy|delete-account)\/?$/.test(url.pathname)) {
        return redirectToHost(url, APP_HOST, url.pathname.replace(/\/?$/, '/'), 308)
      }
      const consoleRoute = matchSpaceConsoleRoute(url.pathname)
      if (consoleRoute) {
        if (consoleRoute.unknown && (request.method === 'GET' || request.method === 'HEAD')) {
          return redirectToHost(url, SPACE_HOST, `/u/${consoleRoute.publicId}/overview`)
        }
        return dispatchSurface(request, url, env, ctx, consoleRoute.target)
      }

      if (url.pathname === '/' || url.pathname === '/space' || url.pathname === '/space/') {
        return dispatchSurface(request, url, env, ctx, '/space/')
      }
      if (url.pathname === '/account') return dispatchSurface(request, url, env, ctx, '/account/')
      if (url.pathname === '/sign-in') return dispatchSurface(request, url, env, ctx, '/sign-in/')
      if (isSpaceSurfacePath(url.pathname)) return dispatchSurface(request, url, env, ctx)
      if (request.method === 'GET' || request.method === 'HEAD') return redirectToHost(url, SPACE_HOST, '/')
      return dispatchSurface(request, url, env, ctx)
    }

    if (request.method === 'GET' || request.method === 'HEAD') {
      if (host === APP_HOST && (url.pathname === '/account' || url.pathname === '/account/')) return redirectToHost(url, SPACE_HOST, '/account/')
      if (host === APP_HOST && (url.pathname === '/sign-in' || url.pathname === '/sign-in/')) return redirectToHost(url, SPACE_HOST, '/sign-in/')
      if (host === APP_HOST && url.pathname === '/mcp/consent') return redirectToHost(url, SPACE_HOST, '/mcp/consent')
      if (host === APP_HOST && url.pathname === '/developer-connections') return redirectToHost(url, SPACE_HOST, '/developer-connections')
      if (host === APP_HOST && (url.pathname === '/admin' || url.pathname.startsWith('/admin/'))) return redirectToHost(url, SPACE_HOST, url.pathname)
      if (host === APP_HOST && (url.pathname === '/ask' || url.pathname === '/ask/')) return redirectToHost(url, SPACE_HOST, '/admin/ai/')
      if (host === APP_HOST && url.pathname === '/download/otya-player') return redirectToHost(url, APP_HOST, '/download/omy-play', 308)
      if (host === APP_HOST && (url.pathname === '/help' || url.pathname === '/help/')) return dispatchSurface(request, url, env, ctx, '/help/')
      if (host === APP_HOST && (url.pathname === '/docs' || url.pathname === '/docs/')) return dispatchSurface(request, url, env, ctx, '/docs/')
      if (host === APP_HOST && (url.pathname === '/status' || url.pathname === '/status/')) return dispatchSurface(request, url, env, ctx, '/status/')
    }

    return dispatchOpenNext(request, env, ctx)
}

function requestCorrelationId(request) {
  const ray = request.headers.get('CF-Ray')
  if (ray && /^[a-f0-9]{16,32}(?:-[a-z0-9]+)?$/i.test(ray)) return ray
  return crypto.randomUUID()
}

function withRequestSecurityHeaders(response, requestId, url) {
  const pathname = url.pathname
  const headers = new Headers(response.headers)
  headers.set('X-Otya-Request-Id', requestId)
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (url.hostname === APP_HOST && pathname === '/receipts') headers.set('Referrer-Policy', 'no-referrer')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  headers.set('Strict-Transport-Security', 'max-age=31536000')
  headers.set('X-Frame-Options', 'DENY')

  // Auth and API responses can contain account, owner or business data.
  // Never allow shared caches to retain them, even when an inner handler
  // accidentally forgets its own cache policy.
  if (pathname === '/auth' || pathname.startsWith('/auth/')
    || pathname === '/api' || pathname.startsWith('/api/')) {
    headers.set('Cache-Control', 'private, no-store, max-age=0')
    const vary = new Set((headers.get('Vary') || '').split(',').map(value => value.trim()).filter(Boolean))
    vary.add('Authorization')
    headers.set('Vary', [...vary].join(', '))
  }

  applyPrivateWebPolicy(headers, url, SPACE_HOST)

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export default {
  ...backendWorker,
  async fetch(request, env, ctx) {
    const requestId = requestCorrelationId(request)
    const url = new URL(request.url)
    try {
      const response = await routeOtyaRequest(request, env, ctx)
      return withRequestSecurityHeaders(response, requestId, url)
    } catch (error) {
      // Deliberately do not log request bodies, credentials, query strings or
      // provider payloads. The request ID is the safe correlation handle.
      console.error(JSON.stringify({
        event: 'otya_core_request_failed',
        requestId,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      }))
      const response = json({ error: 'internal_error', requestId }, 500)
      return withRequestSecurityHeaders(response, requestId, url)
    }
  },
}


