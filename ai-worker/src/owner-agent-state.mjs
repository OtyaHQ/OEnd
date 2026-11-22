const CHAT_WINDOW_MS = 60_000
const CHAT_REQUEST_LIMIT = 30
const RUNTIME_KEY = 'owner:runtime:metadata'
const CHAT_QUOTA_KEY = 'owner:runtime:chat-quota'

export function isOwnerAgentAuthorized(request, expectedSecret) {
  const provided = request.headers.get('X-OTYA-Internal-Secret') || ''
  if (typeof expectedSecret !== 'string' || expectedSecret.length < 32) return false
  if (provided.length !== expectedSecret.length) return false
  let difference = 0
  for (let index = 0; index < expectedSecret.length; index += 1) {
    difference |= provided.charCodeAt(index) ^ expectedSecret.charCodeAt(index)
  }
  return difference === 0
}

export function ownerAgentScope(request) {
  // OEnd sets this header only after OID has verified the owner bearer,
  // device identity and owner grant. O is currently a single-owner product.
  return request.headers.get('X-OTYA-Admin-ID') === 'primary' ? 'primary' : null
}

export function isOwnerConsolePath(pathname) {
  return pathname.startsWith('/api/admin/ai/console/')
}

export function isOwnerChatRequest(request, pathname) {
  return request.method === 'POST'
    && (pathname.endsWith('/chat') || pathname.endsWith('/command'))
}

export async function consumeOwnerChatQuota(storage, now = Date.now()) {
  // SQLite-backed Durable Objects include ctx.storage operations directly in
  // the active transaction. Avoid the legacy transaction-scoped KV object.
  return storage.transaction(async () => {
    const current = await storage.get(CHAT_QUOTA_KEY)
    const validWindow = current
      && Number.isFinite(current.windowStartedAt)
      && now - current.windowStartedAt >= 0
      && now - current.windowStartedAt < CHAT_WINDOW_MS
    const windowStartedAt = validWindow ? current.windowStartedAt : now
    const count = validWindow ? Number(current.count) || 0 : 0
    if (count >= CHAT_REQUEST_LIMIT) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((windowStartedAt + CHAT_WINDOW_MS - now) / 1000)),
        limit: CHAT_REQUEST_LIMIT,
        windowSeconds: CHAT_WINDOW_MS / 1000,
      }
    }
    await storage.put(CHAT_QUOTA_KEY, {
      windowStartedAt,
      count: count + 1,
    })
    return {
      allowed: true,
      remaining: CHAT_REQUEST_LIMIT - count - 1,
      limit: CHAT_REQUEST_LIMIT,
      windowSeconds: CHAT_WINDOW_MS / 1000,
    }
  })
}

export async function recordOwnerAgentRequest(storage, {
  path,
  status,
  durationMs,
  now = Date.now(),
}) {
  return storage.transaction(async transaction => {
    const previous = await transaction.get(RUNTIME_KEY) || {}
    const next = {
      requestsTotal: Math.max(0, Number(previous.requestsTotal) || 0) + 1,
      lastActivityAt: new Date(now).toISOString(),
      lastRoute: String(path || '').slice(0, 120),
      lastStatus: Math.max(100, Math.min(599, Number(status) || 500)),
      lastDurationMs: Math.max(0, Math.min(120_000, Number(durationMs) || 0)),
    }
    await transaction.put(RUNTIME_KEY, next)
    return next
  })
}

export async function ownerAgentRuntimeSnapshot(storage) {
  const metadata = await storage.get(RUNTIME_KEY) || {}
  return {
    ready: true,
    provider: 'cloudflare-durable-object',
    persistence: 'sqlite',
    scope: 'one-instance-per-owner',
    conversationStore: 'Otya D1 remains authoritative',
    chatRateLimit: {
      requests: CHAT_REQUEST_LIMIT,
      windowSeconds: CHAT_WINDOW_MS / 1000,
    },
    requestsTotal: Math.max(0, Number(metadata.requestsTotal) || 0),
    lastActivityAt: typeof metadata.lastActivityAt === 'string' ? metadata.lastActivityAt : null,
    lastRoute: typeof metadata.lastRoute === 'string' ? metadata.lastRoute : null,
    lastStatus: Number.isFinite(metadata.lastStatus) ? metadata.lastStatus : null,
    lastDurationMs: Number.isFinite(metadata.lastDurationMs) ? metadata.lastDurationMs : null,
  }
}

export async function attachOwnerRuntimeStatus(response, storage) {
  if (!response.ok) return response
  let payload
  try {
    payload = await response.clone().json()
  } catch {
    return response
  }
  const runtime = await ownerAgentRuntimeSnapshot(storage)
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return response
  if (payload.status && typeof payload.status === 'object' && !Array.isArray(payload.status)) {
    payload.status.durable_runtime = runtime
  } else {
    payload.durable_runtime = runtime
  }
  const headers = new Headers(response.headers)
  headers.delete('Content-Length')
  headers.delete('Content-Encoding')
  headers.delete('ETag')
  headers.set('Cache-Control', 'no-store')
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(JSON.stringify(payload), {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export const OWNER_CHAT_REQUEST_LIMIT = CHAT_REQUEST_LIMIT
export const OWNER_CHAT_WINDOW_SECONDS = CHAT_WINDOW_MS / 1000
