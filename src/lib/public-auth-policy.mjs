// The public versioned gateway and its legacy authentication alias must enforce
// the same OID boundary. Private browser-session routes use a service binding.
const PUBLIC_MCP_PATHS = new Set([
  '/auth/mcp/authorize',
  '/auth/mcp/token',
  '/auth/mcp/revoke',
])
const RETIRED_PHONE_PATHS = new Set(['/auth/phone/request', '/auth/phone/verify'])

export function restrictedPublicAuthPath(pathname) {
  if (typeof pathname !== 'string') return true
  let normalized
  try {
    normalized = decodeURIComponent(pathname)
      .replace(/\\/g, '/')
      .replace(/\/{2,}/g, '/')
      .replace(/\/+$/, '')
      .toLowerCase()
  } catch {
    return true
  }
  if (RETIRED_PHONE_PATHS.has(normalized)) return true
  if (normalized === '/auth/internal' || normalized.startsWith('/auth/internal/')) return true
  if (normalized === '/auth/.well-known' || normalized.startsWith('/auth/.well-known/')) return true
  if (normalized === '/auth/mcp' || normalized.startsWith('/auth/mcp/')) {
    // Only the three documented, exact public OAuth endpoints are reachable.
    return !PUBLIC_MCP_PATHS.has(pathname)
  }
  return false
}

// These headers are constructed by trusted server-to-server callers. A public
// request may supply bearer authentication, but never service identity/proof.
export function externalServiceHeaders(input) {
  const headers = new Headers(input)
  for (const name of [
    'x-otya-service',
    'x-otya-service-token',
    'x-otya-session-refresh',
    'x-otya-internal-secret',
    'x-internal-secret',
    'x-otya-admin-action',
  ]) headers.delete(name)
  return headers
}

export async function dispatchLegacyPublicAuth(request, binding, forward) {
  const pathname = new URL(request.url).pathname
  if (restrictedPublicAuthPath(pathname)) {
    const body = RETIRED_PHONE_PATHS.has(pathname)
      ? { error: 'Phone verification is available only through Opoint.', code: 'OPOINT_PHONE_VERIFICATION_ONLY' }
      : { error: 'Not found' }
    return new Response(JSON.stringify(body), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' },
    })
  }
  return forward(binding, new Request(request, { headers: externalServiceHeaders(request.headers) }), 'Authentication service unavailable')
}
