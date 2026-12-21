// Provider errors may contain URLs, headers, payloads or attacker-controlled text.
// Never log the original error or an unrecognized error name at a public boundary.
export function safeUpstreamErrorKind(error) {
  if (error?.name === 'TimeoutError') return 'TimeoutError'
  if (error?.name === 'AbortError') return 'AbortError'
  return 'UpstreamError'
}

// Bound time to response headers, not time to finish streaming an APK or other
// response body. A timeout never implies a mutation failed; do not retry here.
export async function fetchServiceHeaders(binding, request, timeoutMs) {
  const controller = new AbortController()
  const signal = AbortSignal.any([request.signal, controller.signal])
  let timer
  let onAbort
  const cancelled = new Promise((_, reject) => {
    onAbort = () => reject(controller.signal.aborted
      ? new DOMException('Upstream response timed out', 'TimeoutError')
      : new DOMException('Request cancelled', 'AbortError'))
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
    timer = setTimeout(() => controller.abort(), timeoutMs)
  })
  // Attach a handler even if the request is already cancelled; avoid a
  // floating rejection and never start an upstream call in that case.
  const upstream = Promise.resolve().then(() => {
    if (signal.aborted) return null
    return binding.fetch(new Request(request, { signal }))
  }).then(response => {
    if (signal.aborted && response?.body) {
      // A binding may resolve after a timeout. Release the abandoned stream.
      void response.body.cancel().catch(() => {})
    }
    return response
  })
  try {
    return await Promise.race([cancelled, upstream])
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
  }
}
