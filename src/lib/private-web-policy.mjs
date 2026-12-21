// Public marketing and signed-in workspaces share a worker, not an indexing policy.
export const PRIVATE_WEB_PATHS = Object.freeze([
  '/account', '/my-account', '/admin', '/space', '/u', '/sign-in',
  '/telegram-login', '/developer-connections', '/mcp/consent', '/ask',
  '/auth', '/api', '/internal',
])

export function isPrivateWebPath(pathname) {
  return PRIVATE_WEB_PATHS.some(path => pathname === path || pathname.startsWith(path + '/'))
}

export function applyPrivateWebPolicy(headers, url, spaceHost) {
  const inSpace = url.hostname === spaceHost
  if (!inSpace && !isPrivateWebPath(url.pathname)) return
  headers.set('X-Robots-Tag', 'noindex, nofollow')
  // Content-hashed framework assets are safe to cache; account pages, RSC
  // payloads, redirects and error responses must never enter a shared cache.
  if (inSpace && url.pathname.startsWith('/_next/static/')) return
  headers.set('Cache-Control', 'private, no-store, max-age=0')
}

export function privateSpaceRobotsResponse(method) {
  return new Response(method === 'HEAD' ? null : 'User-agent: *\nDisallow: /\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
