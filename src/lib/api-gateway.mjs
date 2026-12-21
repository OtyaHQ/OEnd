const OMY_SERVICE = Object.freeze({ binding: 'OMY_API', origin: 'https://omy.internal' })
const ROUTES = Object.freeze([
  { prefix: '/v1/webhooks/egosms', binding: 'AUTH', origin: 'https://oid.internal', upstreamPrefix: '/internal/webhooks/egosms', exact: true },
  { prefix: '/v1/auth', binding: 'AUTH', origin: 'https://oid.internal', upstreamPrefix: '/auth' },
  { prefix: '/v1/opoint', binding: 'OPOINT_API', origin: 'https://opoint.internal', upstreamPrefix: '/v1' },

  // Omy health is a non-versioned readiness endpoint in the product Worker.
  { prefix: '/v1/omy/health', ...OMY_SERVICE, upstreamPrefix: '/health', exact: true },
  { prefix: '/v1/omy-play/health', ...OMY_SERVICE, upstreamPrefix: '/health', exact: true, legacy: true },

  // APK assets are served from the Omy Worker root, not /v1/apk/*.
  { prefix: '/v1/omy/apk/arm64', ...OMY_SERVICE, upstreamPrefix: '/apk/arm64', exact: true },
  { prefix: '/v1/omy/apk/arm32', ...OMY_SERVICE, upstreamPrefix: '/apk/arm32', exact: true },
  { prefix: '/v1/omy-play/apk/arm64', ...OMY_SERVICE, upstreamPrefix: '/apk/arm64', exact: true, legacy: true },
  { prefix: '/v1/omy-play/apk/arm32', ...OMY_SERVICE, upstreamPrefix: '/apk/arm32', exact: true, legacy: true },

  // New clients use /v1/omy/*; the Omy Worker owns the /v1/* contract.
  { prefix: '/v1/omy', ...OMY_SERVICE, upstreamPrefix: '/v1' },

  // Compatibility aliases for previously published route groups.
  { prefix: '/v1/omy-play', ...OMY_SERVICE, upstreamPrefix: '/v1', legacy: true },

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
const RETIRED_SHARED_PHONE_PATHS = new Set(['/v1/auth/phone/request', '/v1/auth/phone/verify'])
const PRIVATE_OID_MCP_PATHS = new Set([
  '/v1/auth/mcp/verify',
  '/v1/auth/mcp/consent/context',
  '/v1/auth/mcp/consent/respond',
  '/v1/auth/.well-known/oauth-authorization-server',
  '/v1/auth/mcp/clients',
  '/v1/auth/mcp/grants',
  '/v1/auth/mcp/grants/revoke-all',
])

export function resolveVersionedApiRoute(pathname) {
  if (typeof pathname !== 'string'
    || RETIRED_SHARED_PHONE_PATHS.has(pathname)
    || PRIVATE_OID_MCP_PATHS.has(pathname)
    || pathname.startsWith('/v1/auth/mcp/clients/')
    || pathname.startsWith('/v1/auth/mcp/grants/')) return null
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
  const headers = new Headers(request.headers)
  // Public API requests are bearer-token based; browser cookies are not forwarded.
  headers.delete('cookie')
  headers.set('x-forwarded-host', incoming.hostname)
  headers.set('x-forwarded-proto', 'https')
  headers.set('x-otya-gateway-version', '1')
  const init = { method: request.method, headers, redirect: 'manual' }
  if (request.method !== 'GET' && request.method !== 'HEAD' && request.body) {
    init.body = request.body
    init.duplex = 'half'
  }
  try {
    const response = await binding.fetch(new Request(upstream, init))
    return applyGatewayHeaders(response, origin)
  } catch (error) {
    console.error('[otya-api-gateway]', route.binding, error instanceof Error ? error.name : 'UnknownError')
    const response = json({ error: 'upstream_unavailable' }, 503)
    return origin ? applyGatewayHeaders(response, origin) : response
  }
}
