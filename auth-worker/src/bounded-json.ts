/** Read a small authentication JSON object without buffering an unbounded body. */
export async function readBoundedJsonObject(
  request: Request,
  maxBytes: number,
): Promise<Record<string, unknown> | null> {
  const declared = request.headers.get('content-length')
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    // Cancel without blocking on the peer or a tee'd request body.
    void request.body?.cancel().catch(() => undefined)
    return null
  }
  if (!request.body) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let raw = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => undefined)
        return null
      }
      raw += decoder.decode(value, { stream: true })
    }
    raw += decoder.decode()
    const value: unknown = JSON.parse(raw)
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
    return value as Record<string, unknown>
  } catch {
    void reader.cancel().catch(() => undefined)
    return null
  } finally {
    reader.releaseLock()
  }
}
