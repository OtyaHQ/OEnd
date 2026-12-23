import { restrictedPublicAuthPath, externalServiceHeaders } from './public-auth-policy.mjs'
import { fetchServiceHeaders, safeUpstreamErrorKind } from './upstream-request.mjs'

const UPSTREAM_HEADER_TIMEOUT_MS = 30000

const OMY_SERVICE = Object.freeze({ binding: 'OMY_API', origin: 'https://omy.internal' })
const ROUTES = Object.freeze([
  { prefix: '/v1/webhooks/egosms', binding: 'AUTH', origin: 'https://oid.internal', upstreamPrefix: '/internal/webhooks/egosms', exact: true },
  { prefix: '/v1/auth', binding: 'AUTH', origin: 'https://oid.internal', upstreamPrefix: '/auth' },
  { prefix: '/v1/client/receipt-pairing', binding: 'OPOINT_API', origin: 'https://opoint.internal', upstreamPrefix: '/v1/client/receipt-pairing', exact: true },
  { prefix: '/v1/client/receipts', binding: 'OPOINT_API', origin: 'https://opoint.internal', upstreamPrefix: '/v1/client/receipts', exact: true },
  { prefix: '/v1/opoint', binding: 'OPOINT_API', origin: 'https://opoint.internal', upstreamPrefix: '/v1' },

  // Canonical and compatibility groups use the same product route map.
  ...['/v1/omy', '/v1/omy-play'].flatMap(prefix => {
    const legacy = prefix === '/v1/omy-play' ? { legacy: true } : {}
    return [
      // Health and published APK assets are not under the product's /v1 root.
      ...['/health', '/apk/arm64', '/apk/arm32'].map(path => ({
        prefix: prefix + path, ...OMY_SERVICE, upstreamPrefix: path, exact: true, ...legacy,
      })),
      { prefix, ...OMY_SERVICE, upstreamPrefix: '/v1', ...legacy },
    ]
  }),

  // Installed Omy clients still use /omy-play/*; Omy normalizes this prefix.
  { prefix: '/omy-play', ...OMY_SERVICE, upstreamPrefix: '/omy-play', legacy: true },
])
const ALLOWED_ORIGINS = new Set(['https://otya.site', 'https://space.otya.site', 'https://omy.otya.site'])
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'])
const ALLOWED_HEADERS = new Set(['accept', 'authorization', 'content-type', 'x-request-id'])
const json = (body, status = 200) => new Response(JSON.stringify(body), {status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','x-content-type-options':'nosniff','x-otya-api-version':'1'}})
function vary(headers, value) {
  const values = (headers.get('vary') || '').split(',').map(x => x.trim()).filter(Boolean)
  if (values.includes('*')) return
  if (!values.some(existing => existing.toLowerCase() === value.toLowerCase())) values.push(value)
  headers.set('vary', values.join(', '))
}
export function resolveVersionedApiRoute(pathname) {
  if (typeof pathname !== 'string') return null
  // Customer APIs use the canonical /v1/client namespace, not staff API aliases.
  if (pathname === '/v1/opoint/client' || pathname.startsWith('/v1/opoint/client/')) return null
  if ((pathname === '/v1/auth' || pathname.startsWith('/v1/auth/'))
    && restrictedPublicAuthPath(pathname.slice('/v1'.length))) return null
  return ROUTES.find(route => route.exact
    ? pathname === route.prefix
    : pathname === route.prefix || pathname.startsWith(route.prefix + '/')) ?? null
}
function corsHeaders(origin) {
  const headers = new Headers({
    'access-control-allow-origin': origin,
    'access-control-expose-headers': 'x-otya-request-id, x-request-id, x-otya-api-version',
    'x-otya-api-version': '1',
  })
  vary(headers, 'Origin')
  return headers
}
function preflight(request, origin) {
  const method = (request.headers.get('access-control-request-method') || '').toUpperCase()
  if (!ALLOWED_METHODS.has(method)) return json({ error: 'cors_method_not_allowed' }, 403)
  const requestedHeaders = (request.headers.get('access-control-request-headers') || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
  if (requestedHeaders.some(header => !ALLOWED_HEADERS.has(header))) return json({ error: 'cors_header_not_allowed' }, 403)
  const headers = corsHeaders(origin)
  headers.set('access-control-allow-methods', [...ALLOWED_METHODS].join(', '))
  headers.set('access-control-allow-headers', [...ALLOWED_HEADERS].join(', '))
  headers.set('access-control-max-age', '600')
  headers.set('cache-control', 'private, no-store, max-age=0')
  return new Response(null, { status: 204, headers })
}
function applyGatewayHeaders(response, origin = '') {
  const headers = new Headers(response.headers)
  headers.set('x-otya-api-version', '1')
  headers.set('cache-control', 'private, no-store, max-age=0')
  headers.set('x-content-type-options', 'nosniff')
  // The public gateway is the sole CORS authority. Do not inherit an upstream
  // service's broader policy or allow an internal response to set browser cookies.
  for (const name of [...headers.keys()]) {
    if (name.startsWith('access-control-') || name === 'set-cookie' || name === 'set-cookie2') headers.delete(name)
  }
  vary(headers, 'Origin')
  if (origin) {
    for (const [name, value] of corsHeaders(origin)) {
      if (name !== 'vary') headers.set(name, value)
    }
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
/**
 * External clients use one host and a versioned route contract. The Omy
 * gateway maps canonical /v1/omy resources to the Omy Worker's /v1 API and
 * maps its health probe to /health. Legacy /omy-play routes remain available
 * during installed-client migration. Product Workers are private bindings.
 */
export async function dispatchVersionedApiRequest(request, env) {
  const incoming = new URL(request.url)
  const route = resolveVersionedApiRoute(incoming.pathname)
  if (!route) return json({ error: 'api_route_not_found' }, 404)
  const origin = request.headers.get('origin') || ''
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: 'origin_not_allowed' }, 403)
  if (request.method === 'OPTIONS') {
    if (!origin) return json({ error: 'cors_origin_required' }, 400)
    return preflight(request, origin)
  }
  if (!ALLOWED_METHODS.has(request.method)) return json({ error: 'method_not_allowed' }, 405)
  const binding = env?.[route.binding]
  if (!binding?.fetch) return json({ error: 'service_unavailable' }, 503)
  const suffix = incoming.pathname.slice(route.prefix.length)
  const upstream = new URL(route.origin)
  upstream.pathname = route.upstreamPrefix + suffix
  upstream.search = incoming.search
  const headers = externalServiceHeaders(request.headers)
  // Customer history has no caller-selected company, staff, or phone scope.
  if (['/v1/client/receipts', '/v1/client/receipt-pairing'].includes(upstream.pathname) && route.binding === 'OPOINT_API') {
    for (const name of [...headers.keys()]) {
      if (!['authorization', 'accept', 'content-type', 'x-request-id'].includes(name)) headers.delete(name)
    }
  }
  // Public API requests are bearer-token based; browser cookies are not forwarded.
  headers.delete('cookie')
  headers.set('x-forwarded-host', incoming.hostname)
  headers.set('x-forwarded-proto', 'https')
  headers.set('x-otya-gateway-version', '1')
  const init = { method: request.method, headers, redirect: 'manual', signal: request.signal }
  if (request.method !== 'GET' && request.method !== 'HEAD' && request.body) {
    init.body = request.body
    init.duplex = 'half'
  }
  try {
    const response = await fetchServiceHeaders(binding, new Request(upstream, init), UPSTREAM_HEADER_TIMEOUT_MS)
    return applyGatewayHeaders(response, origin)
  } catch (error) {
    console.error('[otya-api-gateway]', route.binding, safeUpstreamErrorKind(error))
    const response = json({ error: 'upstream_unavailable' }, 503)
    return origin ? applyGatewayHeaders(response, origin) : response
  }
}


