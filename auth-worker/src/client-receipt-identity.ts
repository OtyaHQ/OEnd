// OID is the authoritative identity service; no provider account is a receipt owner.
// Infrastructure is injected so the same policy can run with SQLite or D1.
export const CLIENT_ONBOARDING_PATH = '/auth/client/onboarding/status'
export const RECEIPT_RECIPIENT_PATH = '/internal/atlas/receipt-recipient'
const subjectPattern = /^[A-Za-z0-9._:-]{1,128}$/
const phonePattern = /^\+256[0-9]{9}$/
type Identity = {
  id: string
  email: string | null
  is_verified: number
  phone_number: string | null
  phone_verified_at: string | null
  phone_verification_method: string | null
}
type Secret = string | { get(): Promise<string> }
export type ClientReceiptIdentityEnv = {
  OTYA_CLIENT_RECEIPT_IDENTITY_ENABLED?: string
  CLIENT_RECEIPT_SERVICE_TOKEN?: Secret
}
type Ports = {
  authenticate: (request: Request) => Promise<Identity | null>
  authenticateService: (provided: string, expected?: Secret) => Promise<boolean>
  reserve: (actor: string) => Promise<boolean>
  read: (request: Request, limit: number) => Promise<Record<string, unknown> | null>
  findPhoneOwners: (phone: string) => Promise<Identity[]>
}
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { 'cache-control': 'private, no-store, max-age=0', 'x-content-type-options': 'nosniff' },
})
function emailVerified(user: Identity): boolean {
  return user.is_verified === 1 && typeof user.email === 'string' && user.email.length > 0
}
function phoneVerified(user: Identity): boolean {
  return typeof user.phone_number === 'string' && phonePattern.test(user.phone_number)
    && typeof user.phone_verified_at === 'string' && Number.isFinite(Date.parse(user.phone_verified_at))
    && user.phone_verification_method === 'egosms'
}
export async function handleClientReceiptIdentity(request: Request, env: ClientReceiptIdentityEnv, ports: Ports): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== CLIENT_ONBOARDING_PATH && url.pathname !== RECEIPT_RECIPIENT_PATH) return null
  if (env.OTYA_CLIENT_RECEIPT_IDENTITY_ENABLED !== 'true' || url.search) return json({ error: 'not_available' }, 404)
  const isLookup = url.pathname === RECEIPT_RECIPIENT_PATH
  if (request.method !== (isLookup ? 'POST' : 'GET')) return json({ error: 'method_not_allowed' }, 405)
  try {
    // Atlas authorizes each sale and branch before calling this capability.
    // The private binding, dedicated service secret, and current actor are required.
    if (isLookup && (request.headers.get('x-otya-service') !== 'atlas-receipts'
      || !await ports.authenticateService(request.headers.get('x-otya-service-token') ?? '', env.CLIENT_RECEIPT_SERVICE_TOKEN))) {
      return json({ error: 'service_not_allowed' }, 403)
    }
    const actor = await ports.authenticate(request)
    if (!actor || !subjectPattern.test(actor.id)) return json({ error: 'authentication_required' }, 401)
    if (!isLookup) {
      const email_verified = emailVerified(actor)
      const phone_verified = phoneVerified(actor)
      return json({ ok: true, user_id: actor.id, ready: email_verified && phone_verified, email_verified, phone_verified })
    }
    if (!emailVerified(actor)) return json({ error: 'verification_required' }, 403)
    // Reserve before parsing or lookup to bound even invalid/enumerating requests.
    if (!await ports.reserve(actor.id)) return json({ error: 'rate_limited' }, 429)
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
      return json({ error: 'invalid_request' }, 400)
    }
    const body = await ports.read(request, 1024)
    if (!body || Object.keys(body).length !== 2
      || typeof body.phone_number !== 'string' || !phonePattern.test(body.phone_number)
      || typeof body.branch_id !== 'string' || !subjectPattern.test(body.branch_id)) return json({ error: 'invalid_request' }, 400)
    const matches = await ports.findPhoneOwners(body.phone_number)
    const recipient = matches.length === 1 ? matches[0] : undefined
    // Never return contact data, reason for no match or provider identifiers.
    if (!recipient || recipient.phone_number !== body.phone_number || !subjectPattern.test(recipient.id)
      || !emailVerified(recipient) || !phoneVerified(recipient)) return json({ ok: false }, 404)
    return json({ ok: true, recipient_subject: recipient.id })
  } catch {
    // Fail closed without logging credentials, phone numbers, or SQL errors.
    return json({ error: 'identity_unavailable' }, 503)
  }
}
