import { sendResendEmail } from './resend'
import { atlasStaffWorkspaceLinks } from './opoint-staff-invitation'

type SecretBinding = string | { get(): Promise<string> }
interface Statement {
  bind(...values: unknown[]): Statement
  first<T = Record<string, unknown>>(): Promise<T | null>
}
interface Database {
  prepare(sql: string): Statement
}
interface OpointAccountNotificationEnv {
  AUTH_DB?: Database
  RESEND_API_KEY?: string
  OTYA_EMAIL_TRANSPORT?: Parameters<typeof sendResendEmail>[2]
  OPOINT_INVITE_SERVICE_TOKEN?: SecretBinding
  ATLAS_WORKSPACE_ORIGIN?: string
}

const ACCOUNT_EVENT_PATH = '/internal/notifications/opoint/account-event'
const ALLOWED_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'AGENT', 'ACCOUNTANT', 'AUDITOR'])
const ALLOWED_EVENTS = new Set([
  'INVITATION_ACCEPTED',
  'MEMBERSHIP_ACTIVATED',
  'MEMBERSHIP_SUSPENDED',
  'MEMBERSHIP_RESUMED',
  'MEMBERSHIP_REVOKED',
])
const ALLOWED_STATUSES = new Set(['PENDING', 'ACTIVE', 'SUSPENDED', 'REVOKED'])
const EVENT_STATUS: Record<string, string> = {
  INVITATION_ACCEPTED: 'PENDING',
  MEMBERSHIP_ACTIVATED: 'ACTIVE',
  MEMBERSHIP_SUSPENDED: 'SUSPENDED',
  MEMBERSHIP_RESUMED: 'ACTIVE',
  MEMBERSHIP_REVOKED: 'REVOKED',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
    : ''
}

async function resolveSecret(value: SecretBinding | undefined): Promise<string> {
  if (typeof value === 'string') return value
  if (!value || typeof value.get !== 'function') return ''
  try {
    const secret = await value.get()
    return typeof secret === 'string' ? secret : ''
  } catch {
    return ''
  }
}

async function matchesServiceToken(provided: string, expected: string): Promise<boolean> {
  if (provided.length < 32 || expected.length < 32 || provided.length > 512 || expected.length > 512) return false
  const encoder = new TextEncoder()
  const [left, right] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  const a = new Uint8Array(left)
  const b = new Uint8Array(right)
  let difference = 0
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index]
  return difference === 0
}

async function readObject(request: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  let raw: string
  try {
    raw = await request.text()
  } catch {
    return null
  }
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return null
  try {
    const value: unknown = JSON.parse(raw)
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null
  } catch {
    return null
  }
}

function accountEventCopy(eventType: string, status: string, companyName: string): string {
  const scope = companyName || 'your Atlas workspace'
  if (eventType === 'INVITATION_ACCEPTED') {
    return 'Your invitation to ' + scope + ' has been accepted. Your membership is still pending activation by a company owner or administrator. You will receive access after activation.'
  }
  if (eventType === 'MEMBERSHIP_ACTIVATED') {
    return 'Your membership in ' + scope + ' is now active. Sign in with your Otya Account to access the operations assigned to you.'
  }
  if (eventType === 'MEMBERSHIP_SUSPENDED') {
    return 'Your membership in ' + scope + ' has been suspended. Access to company operations is paused. Contact the company owner or administrator if you need clarification.'
  }
  if (eventType === 'MEMBERSHIP_RESUMED') {
    return 'Your membership in ' + scope + ' has been reactivated. Previously suspended work assignments are not automatically restored; check with your administrator for current assignments.'
  }
  return 'Your membership in ' + scope + ' has been revoked. Access to company operations is no longer available. Current status: ' + status + '.'
}

export async function handleOpointStaffAccountEvent(
  request: Request,
  env: OpointAccountNotificationEnv,
): Promise<Response | null> {
  if (new URL(request.url).pathname !== ACCOUNT_EVENT_PATH) return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const expectedToken = await resolveSecret(env.OPOINT_INVITE_SERVICE_TOKEN)
  if (request.headers.get('x-otya-service') !== 'opoint'
    || !(await matchesServiceToken(request.headers.get('x-otya-service-token') || '', expectedToken))) {
    return json({ error: 'Service not allowed' }, 403)
  }
  if (!env.AUTH_DB || (!env.RESEND_API_KEY && !env.OTYA_EMAIL_TRANSPORT)) return json({ error: 'Email service unavailable' }, 503)

  const body = await readObject(request, 4096)
  if (!body) return json({ error: 'Invalid account event' }, 400)

  const identitySubject = cleanText(body.identitySubject, 128)
  const eventKey = cleanText(body.eventKey, 160)
  const eventType = cleanText(body.eventType, 40)
  const role = cleanText(body.role, 24).toUpperCase()
  const status = cleanText(body.status, 24).toUpperCase()
  const companyName = cleanText(body.companyName, 120)

  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(identitySubject)
    || !/^[A-Za-z0-9._:/-]{1,160}$/.test(eventKey)
    || !ALLOWED_EVENTS.has(eventType)
    || !ALLOWED_ROLES.has(role)
    || !ALLOWED_STATUSES.has(status)
    || EVENT_STATUS[eventType] !== status) {
    return json({ error: 'Invalid account event fields' }, 400)
  }

  try {
    // Resolve the recipient from the verified OID account. Callers cannot choose an address.
    const recipient = await env.AUTH_DB.prepare(
      'SELECT email,name,is_verified FROM users WHERE id = ? LIMIT 1',
    ).bind(identitySubject).first<{ email?: string | null; name?: string | null; is_verified?: number }>()

    const email = typeof recipient?.email === 'string' ? recipient.email.trim().toLowerCase() : ''
    if (Number(recipient?.is_verified ?? 0) !== 1 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
      return json({ accepted: false, skipped: true, reason: 'verified_account_email_unavailable' }, 202)
    }

    const name = cleanText(recipient?.name, 100).split(' ')[0] || 'there'
    const workspaceLinks = atlasStaffWorkspaceLinks(env.ATLAS_WORKSPACE_ORIGIN)
    const emailId = await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya <noreply@otya.site>',
      to: [email],
      replyTo: 'support@otya.site',
      subject: 'Atlas service notice: membership update',
      text: [
        'Hi ' + name + ',',
        '',
        accountEventCopy(eventType, status, companyName),
        '',
        'Account role: ' + role + '.',
        'Membership status: ' + status + '.',
        ...(status === 'ACTIVE' && workspaceLinks ? ['', 'Open your private Atlas workspace: ' + workspaceLinks.signIn, 'Bookmark this address on your work device.'] : []),
        '',
        'For help, contact your company administrator or Otya Support.',
        '— The Otya Team',
      ].join('\n'),
      idempotencyKey: 'opoint/account-event/' + eventKey,
      tags: [
        { name: 'product', value: 'opoint' },
        { name: 'kind', value: 'account-event' },
      ],
    }, env.OTYA_EMAIL_TRANSPORT)
    return json({ accepted: true, emailId }, 202)
  } catch (error) {
    console.error('[auth/opoint-email] account notice failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Account notice could not be delivered' }, 502)
  }
}
