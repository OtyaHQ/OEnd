// OID owns identity and OTPs. Appwrite receives only opaque, environment-bound
// identifiers and generic notification evidence, never business or OTP data.
type Secret = string | { get(): Promise<string> }
export interface AppwriteBridgeEnv {
  OTYA_APPWRITE_BRIDGE_ENABLED?: string
  OTYA_APPWRITE_WEBHOOK_ENABLED?: string
  OTYA_APPWRITE_ENVIRONMENT?: string
  OTYA_APPWRITE_PROJECT_ID?: string
  OTYA_APPWRITE_IDENTITY_KEY?: Secret
  OTYA_APPWRITE_WEBHOOK_SECRET?: Secret
}
type Dependencies = {
  // Must validate the live OID session and return the stable internal subject.
  authorize(request: Request): Promise<string | null>
  reserve(subject: string): Promise<boolean>
  fetchImpl?: typeof fetch
}
type Delivery = { deliveryId: string; messageId: string; status: string }
const PROJECTS = Object.freeze({ staging: 'otya-client-staging', production: '6b30a85b0007421613d7' })
const ENDPOINT = 'https://fra.cloud.appwrite.io/v1'
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/
const SUBJECT = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/
const LIMIT = 32768
const encoder = new TextEncoder()
function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: {
    'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff',
  } })
}
function config(env: AppwriteBridgeEnv): string | null {
  const mode = env.OTYA_APPWRITE_ENVIRONMENT
  if (mode !== 'staging' && mode !== 'production') return null
  return env.OTYA_APPWRITE_PROJECT_ID === PROJECTS[mode] ? PROJECTS[mode] : null
}
async function secretValue(value: Secret | undefined): Promise<string> {
  try {
    const valueString = typeof value === 'string' ? value : await value?.get()
    return typeof valueString === 'string' && /^[\x21-\x7e]{32,4096}$/.test(valueString) ? valueString : ''
  } catch { return '' }
}
function hex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}
export async function appwriteSubject(project: string, subject: string): Promise<string> {
  if (!SUBJECT.test(subject)) throw new Error('invalid_subject')
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode('otya-appwrite-v1:' + project + ':' + subject))
  return 'oid-' + hex(new Uint8Array(digest)).slice(0, 32)
}
async function readBytes(source: Request | Response, max = LIMIT): Promise<Uint8Array | null> {
  const size = source.headers.get('content-length')
  if (size !== null && /^\d+$/.test(size) && Number(size) > max) {
    void source.body?.cancel().catch(() => undefined)
    return null
  }
  if (!source.body) return null
  const buffer = new Uint8Array(max)
  const reader = source.body.getReader()
  let count = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return buffer.slice(0, count)
      if (count + value.length > max) {
        void reader.cancel().catch(() => undefined)
        return null
      }
      buffer.set(value, count)
      count += value.length
    }
  } catch { return null } finally { reader.releaseLock() }
}
function parse(bytes: Uint8Array | null): Record<string, unknown> | null {
  if (!bytes) return null
  try {
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
  } catch { return null }
}
// A JWT alone survives refresh revocation for its remaining lifetime. Require
// the live refresh credential too, plus the current OID account's verified
// contact. These checks run before Appwrite receives a request.
export async function authorizeAppwriteBridgeRequest(request: Request, authority: {
  verifyBearer(token: string): Promise<string | null>
  refreshOwner(refresh: string): Promise<string | null>
  eligibleAccount(subject: string): Promise<boolean>
}): Promise<string | null> {
  const header = request.headers.get('Authorization') ?? ''
  if (!header.startsWith('Bearer ') || header.length > 8192) return null
  const subject = await authority.verifyBearer(header.slice(7))
  if (!subject || !SUBJECT.test(subject)) return null
  const body = parse(await readBytes(request, 1024))
  if (!body || Object.keys(body).length !== 1 || typeof body.refresh_token !== 'string'
      || !/^[a-f0-9]{64}$/.test(body.refresh_token)) return null
  if (await authority.refreshOwner(body.refresh_token) !== subject) return null
  return await authority.eligibleAccount(subject) ? subject : null
}
function validSupportingUser(data: Record<string, unknown> | null, id: string): boolean {
  // Refuse a shadow account with independent contact credentials.
  return data?.$id === id && data.status === true && data.email === '' && data.phone === ''
}
export async function handleAppwriteSession(
  request: Request, env: AppwriteBridgeEnv, deps: Dependencies,
): Promise<Response | null> {
  if (new URL(request.url).pathname !== '/auth/appwrite/session') return null
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (env.OTYA_APPWRITE_BRIDGE_ENABLED !== 'true') return json({ error: 'not_found' }, 404)
  if (new URL(request.url).search) return json({ error: 'invalid_request' }, 400)
  try {
    // Validate before contacting Appwrite. Never use a caller-supplied user ID.
    const subject = await deps.authorize(request)
    if (!subject || !SUBJECT.test(subject)) return json({ error: 'unauthorized' }, 401)
    if (!(await deps.reserve(subject))) return json({ error: 'rate_limited' }, 429)
    const project = config(env)
    const key = await secretValue(env.OTYA_APPWRITE_IDENTITY_KEY)
    if (!project || !key) return json({ error: 'integration_unavailable' }, 503)
    const id = await appwriteSubject(project, subject)
    const fetchImpl = deps.fetchImpl ?? fetch
    // One bounded deadline applies across lookup, provision and token exchange.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      async function call(path: string, method = 'GET', body?: object) {
        const response = await fetchImpl(ENDPOINT + path, {
          method, redirect: 'error', signal: controller.signal,
          headers: { 'X-Appwrite-Project': project!, 'X-Appwrite-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
          ...(body ? { body: JSON.stringify(body) } : {}),
        })
        if (!response.ok) {
          void response.body?.cancel().catch(() => undefined)
          return { status: response.status, data: null }
        }
        return { status: response.status, data: parse(await readBytes(response)) }
      }
      let user = await call('/users/' + id)
      if (user.status === 404) {
        user = await call('/users', 'POST', { userId: id })
        if (user.status === 409) user = await call('/users/' + id)
      }
      if (!validSupportingUser(user.data, id)) throw new Error('user_unavailable')
      const token = await call('/users/' + id + '/tokens', 'POST', { length: 32, expire: 60 })
      const data = token.data
      if (!data || data.userId !== id || typeof data.$id !== 'string' || !ID.test(data.$id)
        || typeof data.secret !== 'string' || !/^[a-f0-9]{32}$/i.test(data.secret)
        || typeof data.expire !== 'string' || !(Date.parse(data.expire) > Date.now())
        || Date.parse(data.expire) > Date.now() + 90000) throw new Error('invalid_token')
      // A previously authenticated OID device receives a short-lived exchange
      // credential, never Appwrite's privileged API key. No second OTP.
      return json({ ok: true, endpoint: ENDPOINT, project_id: project, token_id: data.$id, secret: data.secret, expires_at: data.expire })
    } finally { clearTimeout(timer) }
  } catch {
    return json({ error: 'integration_unavailable' }, 503)
  }
}
const STATUS = new Set(['draft', 'scheduled', 'processing', 'sent', 'failed'])
export async function handleAppwriteWebhook(
  request: Request, env: AppwriteBridgeEnv, record: (delivery: Delivery) => Promise<void>,
  now = Date.now(),
): Promise<Response | null> {
  if (new URL(request.url).pathname !== '/internal/webhooks/appwrite') return null
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (env.OTYA_APPWRITE_WEBHOOK_ENABLED !== 'true') return json({ error: 'not_found' }, 404)
  const key = await secretValue(env.OTYA_APPWRITE_WEBHOOK_SECRET)
  if (!config(env) || !key) return json({ error: 'integration_unavailable' }, 503)
  const deliveryId = request.headers.get('x-appwrite-webhook-delivery-id') ?? ''
  const stamp = request.headers.get('x-appwrite-webhook-timestamp') ?? ''
  const signature = request.headers.get('x-appwrite-webhook-signature-256') ?? ''
  if (!/^[a-zA-Z0-9._-]{1,128}$/.test(deliveryId) || !/^\d{10}$/.test(stamp)
      || Math.abs(now / 1000 - Number(stamp)) > 300 || !/^sha256=[a-f0-9]{64}$/.test(signature)) {
    return json({ error: 'unauthorized' }, 401)
  }
  const bytes = await readBytes(request)
  if (!bytes) return json({ error: 'invalid_request' }, 400)
  const prefix = encoder.encode(deliveryId + '.' + stamp + '.')
  const signed = new Uint8Array(prefix.length + bytes.length)
  signed.set(prefix)
  signed.set(bytes, prefix.length)
  const expected = new Uint8Array(32)
  for (let i = 0; i < expected.length; i++) expected[i] = parseInt(signature.slice(7 + i * 2, 9 + i * 2), 16)
  const hmac = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  if (!(await crypto.subtle.verify('HMAC', hmac, expected, signed))) return json({ error: 'unauthorized' }, 401)
  const data = parse(bytes)
  // Only evidence for Otya-generated opaque message IDs is recorded. Other
  // webhook headers are unsigned; they never influence identity or authorization.
  if (!data || typeof data.$id !== 'string' || !/^otya-[a-f0-9]{30}$/.test(data.$id)
      || data.providerType !== 'push' || typeof data.status !== 'string' || !STATUS.has(data.status)) {
    return json({ ok: true, ignored: true })
  }
  try {
    // The persistent sink uses the signed delivery ID as a unique key.
    await record({ deliveryId, messageId: data.$id, status: data.status })
    return json({ ok: true })
  } catch { return json({ error: 'integration_unavailable' }, 503) }
}
