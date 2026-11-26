const SAFE_METHODS = new Set(['GET'])
const WRITE_METHODS = new Set(['POST', 'PATCH', 'DELETE'])
const ALLOWED_METHODS = new Set([...SAFE_METHODS, ...WRITE_METHODS])

/**
 * Browser-facing session endpoints are bound to one exact origin, not merely
 * a registrable site. A sibling subdomain is same-site but is not trusted.
 * State-changing methods require the exact Origin header.
 */
export function isAllowedSameOriginBrowserRequest({
  method,
  origin,
  requestOrigin,
  secFetchSite,
}) {
  const normalizedMethod = String(method || '').toUpperCase()
  if (!ALLOWED_METHODS.has(normalizedMethod)) return false
  if (!requestOrigin || (origin && origin !== requestOrigin)) return false

  const fetchSite = String(secFetchSite || '').toLowerCase()
  if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) return false

  if (WRITE_METHODS.has(normalizedMethod)) {
    return origin === requestOrigin && (!fetchSite || fetchSite === 'same-origin')
  }

  return true
}
