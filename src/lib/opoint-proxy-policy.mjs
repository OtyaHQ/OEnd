const SAFE_METHODS = new Set(['GET'])
const WRITE_METHODS = new Set(['POST', 'PATCH'])
const ALLOWED_METHODS = new Set([...SAFE_METHODS, ...WRITE_METHODS])

/**
 * Enforce the exact browser origin before a request reaches the private
 * Opoint Worker. "same-site" is deliberately not enough: a sibling Otya
 * subdomain is not trusted to send authenticated mutations.
 */
export function isAllowedOpointProxyRequest({ method, origin, requestOrigin, secFetchSite }) {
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

/** Convert a Next catch-all route into the Opoint Worker's fixed /v1 path without traversal. */
export function opointUpstreamPath(parts) {
  if (!Array.isArray(parts) || parts.length === 0) return null
  if (parts.some(part => typeof part !== 'string' || !part || part === '.' || part === '..' || part.includes('/') || part.includes(String.fromCharCode(92)))) {
    return null
  }
  return '/' + parts.map(part => encodeURIComponent(part)).join('/')
}

/** Only an explicit 401 from OID establishes an invalid refresh credential. */
export async function requestOpointSessionRefresh(auth, refreshToken) {
  if (!refreshToken) return null
  const response = await auth.fetch(new Request('https://auth/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
    signal: AbortSignal.timeout(8000),
    redirect: 'manual',
  }))
  if (response.status === 401) return null
  if (!response.ok) throw new Error('Identity refresh unavailable')
  const data = await response.json().catch(() => null)
  const accessToken = typeof data?.access_token === 'string' ? data.access_token.trim() : ''
  const rotatedRefresh = typeof data?.refresh_token === 'string' ? data.refresh_token.trim() : ''
  if (!accessToken) throw new Error('Incomplete identity refresh response')
  return { accessToken, ...(rotatedRefresh ? { refreshToken: rotatedRefresh } : {}) }
}

/** Read an untrusted request stream without buffering beyond the accepted limit. */
export async function readBoundedOpointBody(request, maxBytes) {
  if (!request.body) return new ArrayBuffer(0)
  const reader = request.body.getReader()
  const buffer = new Uint8Array(maxBytes)
  let offset = 0
  try {
    for (;;) {
      const {done, value} = await reader.read()
      if (done) return buffer.buffer.slice(0, offset)
      if (offset + value.byteLength > maxBytes) {
        void reader.cancel().catch(() => {})
        return null
      }
      buffer.set(value, offset)
      offset += value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
}

