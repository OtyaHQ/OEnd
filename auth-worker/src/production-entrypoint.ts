import authWorker from './entrypoint'
import { assertSchemaReady, assertAccountEmailOtpSchemaReady, assertEmailLoginOtpSchemaReady, type D1Database } from './db'
import { getUserById } from './db'
import { verifyJwt } from './crypto'
import { authorizeAppwriteBridgeRequest, handleAppwriteSession, handleAppwriteWebhook, type AppwriteBridgeEnv } from './appwrite-bridge'
import { handleAdminMfa, type AdminMfaEnv } from './admin-mfa'
import { handleGoogleLink } from './google-link'
import { deliverNewDeviceAlert, deliverRegistrationEmails } from './production-email'
import { cleanupAccountEmailOtps } from './account-email-otp'
import { bump, cleanupOtpRateLimits, handleSecureOtpRoute, type SecureOtpEnv } from './secure-otp'
import { handleSecureAccountRoute, type SecureAccountEnv } from './secure-account'
import { cleanupExpiredPhoneVerificationChallenges, handleEgoSmsDeliveryWebhook, handleSecurePhoneRoute, type SecurePhoneEnv } from './secure-phone'
import { inspectEgoSmsReadiness } from './egosms'
import { withAuthSecurityEvent } from './security-events'
import { sendResendEmail } from './resend'
import { handleOEndOperationalMail } from './oend-operational-mail'
import { readBoundedJsonObject } from './bounded-json'
import { handleClientReceiptIdentity, type ClientReceiptIdentityEnv } from './client-receipt-identity'
import { handleOpointStaffAccountEvent } from './opoint-account-notifications'
import { cleanupExpiredMcpOauth, handleMcpOauthRequest } from './mcp-oauth'
import {
  isAllowedOpointStaffInvitationRole,
  isOpointStaffInvitationPath,
} from './opoint-staff-invitation'

interface GoogleTokenPayload {
  sub?: string
  aud?: string
  iss?: string
  exp?: string | number
  iat?: string | number
  email?: string
  email_verified?: string | boolean
  name?: string
  picture?: string
}

type ProductionEnv = Record<string, unknown> & AppwriteBridgeEnv & AdminMfaEnv & SecureOtpEnv & SecureAccountEnv & SecurePhoneEnv & ClientReceiptIdentityEnv & {
  GOOGLE_CLIENT_ID?: string
  GOOGLE_WEB_CLIENT_ID?: string
  RESEND_API_KEY?: string
  OPOINT_INVITE_SERVICE_TOKEN?: string | { get(): Promise<string> }
  OTYA_O_MAIL_SERVICE_TOKEN?: string | { get(): Promise<string> }
  OTYA_OEND_MAIL_SERVICE_TOKEN?: string | { get(): Promise<string> }
  OTYA_OEND_MAIL_VIA_OID?: string
  RESEND_WEBHOOK_SERVICE_TOKEN?: string | { get(): Promise<string> }
  RESEND_WEBHOOK_ID?: string
  RESEND_WEBHOOK_SECRET?: string
  AUTH_DB?: D1Database
  ANALYTICS?: { writeDataPoint?(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void }
  PREVERIFIED_GOOGLE_PAYLOAD?: GoogleTokenPayload
}

let identitySchemaReady: Promise<void> | null = null
let emailLoginOtpSchemaReady: Promise<void> | null = null
let accountEmailOtpSchemaReady: Promise<void> | null = null
const GOOGLE_VERIFY_TIMEOUT_MS = 8000

function configuredGoogleAudiences(env: ProductionEnv): Set<string> {
  return new Set(
    [env.GOOGLE_CLIENT_ID, env.GOOGLE_WEB_CLIENT_ID]
      .map(value => typeof value === 'string' ? value.trim() : '')
      .filter(Boolean),
  )
}

export function isAllowedGoogleAudience(audience: string | undefined, env: ProductionEnv): boolean {
  if (!audience) return false
  return configuredGoogleAudiences(env).has(audience)
}

function authError(message: string, status: number, code?: string): Response {
  return new Response(JSON.stringify({ error: message, ...(code ? { code } : {}) }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function googleError(message: string, status: number): Response {
  return authError(message, status)
}

async function resolveSecretStoreValue(value: string | { get(): Promise<string> } | undefined): Promise<string> {
  if (typeof value === 'string') return value
  if (!value || typeof value.get !== 'function') return ''
  try {
    const secret = await value.get()
    return typeof secret === 'string' ? secret : ''
  } catch {
    return ''
  }
}

async function matchesInternalServiceSecret(provided: string, expected: string): Promise<boolean> {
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

async function handleOpointStaffInvitation(request: Request, env: ProductionEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (!isOpointStaffInvitationPath(url.pathname)) return null
  if (request.method !== 'POST') return authError('Method not allowed', 405)
  // The service binding is the network boundary; the shared secret is a second
  // authorization boundary so another bound Worker cannot impersonate Opoint.
  const expectedServiceSecret = await resolveSecretStoreValue(env.OPOINT_INVITE_SERVICE_TOKEN)
  if (request.headers.get('x-otya-service') !== 'opoint'
    || !(await matchesInternalServiceSecret(
      request.headers.get('x-otya-service-token') || '',
      expectedServiceSecret,
    ))) return authError('Service not allowed', 403)
  const rawBody = await request.text()
  if (new TextEncoder().encode(rawBody).byteLength > 4096) return authError('Payload too large', 413)

  let body: Record<string, unknown>
  try {
    const value = JSON.parse(rawBody)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return authError('Invalid invitation payload', 400)
    body = value as Record<string, unknown>
  } catch {
    return authError('Invalid JSON body', 400)
  }

  const invitationId = typeof body.invitationId === 'string' ? body.invitationId.trim().toLowerCase() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const displayName = typeof body.displayName === 'string'
    ? body.displayName.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120)
    : ''
  const role = typeof body.role === 'string' ? body.role.trim().toUpperCase() : ''
  const token = typeof body.token === 'string' ? body.token.trim().toLowerCase() : ''
  const expiresAt = typeof body.expiresAt === 'string' ? body.expiresAt.trim() : ''
  const expiration = Date.parse(expiresAt)

  if (!/^[a-z0-9][a-z0-9._:-]{0,127}$/.test(invitationId)) return authError('Invalid invitation ID', 400)
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254) {
    return authError('Invalid invitation email', 400)
  }
  if (!/^[a-f0-9]{64}$/.test(token)) return authError('Invalid invitation token', 400)
  if (!isAllowedOpointStaffInvitationRole(role)) {
    return authError('Invalid invitation role', 400)
  }
  if (!Number.isFinite(expiration) || expiration <= Date.now() || expiration > Date.now() + 49 * 60 * 60 * 1000) {
    return authError('Invalid invitation expiry', 400)
  }
  if (!env.RESEND_API_KEY && !env.OTYA_EMAIL_TRANSPORT) return authError('Email service is unavailable', 503)

  const safeName = displayName
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || email.split('@')[0] || 'there'
  const expiryLabel = new Intl.DateTimeFormat('en-UG', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Kampala',
  }).format(new Date(expiration)) + ' East Africa Time'
  const tokenDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  const digestHex = Array.from(tokenDigest).map(byte => byte.toString(16).padStart(2, '0')).join('')
  try {
    await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya <noreply@otya.site>',
      to: [email],
      replyTo: 'support@otya.site',
      subject: 'You have been invited to Opoint',
      idempotencyKey: `opoint/staff-invitation/${invitationId}/${digestHex}`,
      text: [
        `Hi ${safeName},`,
        '',
        'You have been invited to join the Opoint shop operations workspace.',
        `Your invitation role: ${role}.`,
        '',
        'Sign in to your Otya Account, then enter this one-time invitation code in Opoint:',
        '',
        token,
        '',
        'This invitation expires on ' + expiryLabel + '.',
        'After you accept, the shop owner must activate your membership before you can access shop operations.',
        '',
        'If you were not expecting this invitation, you can ignore this email.',
        '— Otya',
      ].join('\n'),
    }, env.OTYA_EMAIL_TRANSPORT)
    return new Response(JSON.stringify({ accepted: true }), {
      status: 202,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) {
    console.error(JSON.stringify({
      event: 'otya_staff_invitation_email_failed',
      errorType: error instanceof Error ? error.name : 'UnknownError',
    }))
    return authError('Invitation email could not be delivered', 502)
  }
}

async function handleOtyaNextOpsEmail(request: Request, env: ProductionEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== '/internal/notifications/o/ops-report') return null
  if (request.method !== 'POST') return authError('Method not allowed', 405)
  const expectedServiceSecret = await resolveSecretStoreValue(env.OTYA_O_MAIL_SERVICE_TOKEN)
  if (request.headers.get('x-otya-service') !== 'o'
    || !(await matchesInternalServiceSecret(
      request.headers.get('x-otya-service-token') || '',
      expectedServiceSecret,
    ))) return authError('Service not allowed', 403)

  const rawBody = await request.text()
  if (rawBody.length > 32 * 1024) return authError('Payload too large', 413)
  let body: Record<string, unknown>
  try {
    const value = JSON.parse(rawBody)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return authError('Invalid report payload', 400)
    body = value as Record<string, unknown>
  } catch {
    return authError('Invalid JSON body', 400)
  }

  const subject = typeof body.subject === 'string' ? body.subject.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 180) : ''
  const content = typeof body.text === 'string' ? body.text.trim() : ''
  const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
  if (!subject || !content || content.length > 28 * 1024) return authError('Invalid report content', 400)
  if (!/^[a-zA-Z0-9._:/-]{1,256}$/.test(idempotencyKey)) return authError('Invalid idempotency key', 400)
  if (!env.RESEND_API_KEY && !env.OTYA_EMAIL_TRANSPORT) return authError('Email service is unavailable', 503)

  const adminEmailValue = typeof env.ADMIN_EMAILS === 'string' ? env.ADMIN_EMAILS : ''
  const recipients = adminEmailValue.split(',').map(value => value.trim().toLowerCase())
    .filter(value => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value) && value.length <= 254)
  if (recipients.length === 0) return authError('Administrator email recipients are not configured', 503)

  try {
    const emailId = await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya <noreply@otya.site>',
      to: recipients,
      replyTo: 'support@otya.site',
      subject,
      text: content,
      idempotencyKey,
    }, env.OTYA_EMAIL_TRANSPORT)
    return new Response(JSON.stringify({ accepted: true, emailId }), {
      status: 202,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) {
    console.error(JSON.stringify({
      event: 'otya_next_ops_email_failed',
      errorType: error instanceof Error ? error.name : 'UnknownError',
    }))
    return authError('Operations report email could not be delivered', 502)
  }
}

async function handleOtyaSupportReply(request: Request, env: ProductionEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== '/internal/notifications/o/support-reply') return null
  if (request.method !== 'POST') return authError('Method not allowed', 405)

  const expectedServiceSecret = await resolveSecretStoreValue(env.OTYA_O_MAIL_SERVICE_TOKEN)
  if (request.headers.get('x-otya-service') !== 'o'
    || !(await matchesInternalServiceSecret(
      request.headers.get('x-otya-service-token') || '',
      expectedServiceSecret,
    ))) return authError('Service not allowed', 403)

  const rawBody = await request.text()
  if (new TextEncoder().encode(rawBody).byteLength > 16 * 1024) return authError('Payload too large', 413)
  let body: Record<string, unknown>
  try {
    const value = JSON.parse(rawBody)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return authError('Invalid support reply payload', 400)
    body = value as Record<string, unknown>
  } catch {
    return authError('Invalid JSON body', 400)
  }

  const to = typeof body.to === 'string' ? body.to.trim().toLowerCase() : ''
  const subject = typeof body.subject === 'string'
    ? body.subject.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 180)
    : ''
  const content = typeof body.text === 'string' ? body.text.trim() : ''
  const messageId = typeof body.messageId === 'string' ? body.messageId.trim() : ''
  const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''

  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to) || to.length > 254) {
    return authError('Invalid support reply recipient', 400)
  }
  if (!subject || !content || content.length > 8 * 1024) return authError('Invalid support reply content', 400)
  // RFC 5322 Message-ID syntax is bounded and rejects header injection.
  if (!/^<[^<>\s\x00-\x1f\x7f]{1,480}>$/.test(messageId)) return authError('Invalid original message ID', 400)
  if (!/^[a-zA-Z0-9._:/-]{1,256}$/.test(idempotencyKey)) return authError('Invalid idempotency key', 400)
  if (!env.RESEND_API_KEY && !env.OTYA_EMAIL_TRANSPORT) return authError('Email service is unavailable', 503)

  try {
    const emailId = await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya Support <support@otya.site>',
      to: [to],
      replyTo: 'support@otya.site',
      subject,
      text: content,
      headers: { 'In-Reply-To': messageId, References: messageId },
      skipTemplate: true,
      tags: [
        { name: 'source', value: 'otya-ai-support' },
        { name: 'mode', value: 'admin-approved' },
      ],
      idempotencyKey,
    }, env.OTYA_EMAIL_TRANSPORT)
    return new Response(JSON.stringify({ accepted: true, emailId, to }), {
      status: 202,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) {
    console.error(JSON.stringify({
      event: 'otya_support_reply_email_failed',
      errorType: error instanceof Error ? error.name : 'UnknownError',
    }))
    return authError('Support reply could not be delivered', 502)
  }
}

const RESEND_WEBHOOK_MAX_BODY_BYTES = 256 * 1024
const RESEND_WEBHOOK_TOLERANCE_SECONDS = 5 * 60
const RESEND_WEBHOOK_LOOKUP_TIMEOUT_MS = 5_000
const RESEND_WEBHOOK_SECRET_CACHE_MS = 5 * 60 * 1000
const RESEND_OPERATIONAL_EVENTS = new Set([
  'email.sent',
  'email.delivered',
  'email.delivery_delayed',
  'email.complained',
  'email.bounced',
  'email.failed',
  'email.suppressed',
])
let resendWebhookSecretPromise: Promise<string> | null = null
let resendWebhookSecretExpiresAt = 0

function decodeWebhookBase64(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function constantTimeBytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index]
  return difference === 0
}

async function getResendWebhookSigningSecret(env: ProductionEnv): Promise<string> {
  const configured = typeof env.RESEND_WEBHOOK_SECRET === 'string' ? env.RESEND_WEBHOOK_SECRET.trim() : ''
  if (configured.startsWith('whsec_')) return configured
  if (resendWebhookSecretPromise && Date.now() < resendWebhookSecretExpiresAt) return resendWebhookSecretPromise

  resendWebhookSecretExpiresAt = Date.now() + RESEND_WEBHOOK_SECRET_CACHE_MS
  resendWebhookSecretPromise = (async () => {
    const apiKey = typeof env.RESEND_API_KEY === 'string' ? env.RESEND_API_KEY.trim() : ''
    const webhookId = typeof env.RESEND_WEBHOOK_ID === 'string' ? env.RESEND_WEBHOOK_ID.trim() : ''
    if (!apiKey || !webhookId) throw new Error('Resend webhook verification is not configured on OID')
    const response = await fetch(`https://api.resend.com/webhooks/${encodeURIComponent(webhookId)}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(RESEND_WEBHOOK_LOOKUP_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`Resend webhook metadata lookup failed (HTTP ${response.status})`)
    const data = await response.json() as { signing_secret?: unknown }
    const secret = typeof data.signing_secret === 'string' ? data.signing_secret.trim() : ''
    if (!secret.startsWith('whsec_')) throw new Error('Resend returned an invalid webhook signing secret')
    return secret
  })().catch(error => {
    resendWebhookSecretPromise = null
    resendWebhookSecretExpiresAt = 0
    throw error
  })
  return resendWebhookSecretPromise
}

async function verifyResendWebhookSignature(
  rawBody: string,
  svixId: string,
  svixTimestamp: string,
  svixSignature: string,
  secret: string,
): Promise<boolean> {
  const timestamp = Number(svixTimestamp)
  const now = Math.floor(Date.now() / 1000)
  if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > RESEND_WEBHOOK_TOLERANCE_SECONDS) return false
  if (!secret.startsWith('whsec_')) return false
  let keyBytes: Uint8Array
  try { keyBytes = decodeWebhookBase64(secret.slice('whsec_'.length)) } catch { return false }

  const keyBuffer = new ArrayBuffer(keyBytes.byteLength)
  new Uint8Array(keyBuffer).set(keyBytes)
  const key = await crypto.subtle.importKey('raw', keyBuffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signed = new TextEncoder().encode(`${svixId}.${svixTimestamp}.${rawBody}`)
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC', key, signed))
  for (const candidate of svixSignature.trim().split(/\s+/)) {
    const [version, encoded] = candidate.split(',', 2)
    if (version !== 'v1' || !encoded) continue
    try {
      if (constantTimeBytesEqual(expected, decodeWebhookBase64(encoded))) return true
    } catch {}
  }
  return false
}

async function claimResendWebhookEvent(env: ProductionEnv, svixId: string, event: Record<string, unknown>): Promise<boolean> {
  if (!env.AUTH_DB) throw new Error('OID webhook event database is unavailable')
  const data = event.data && typeof event.data === 'object' ? event.data as Record<string, unknown> : {}
  const eventType = typeof event.type === 'string' ? event.type.slice(0, 80) : 'unknown'
  const emailId = typeof data.email_id === 'string' ? data.email_id.slice(0, 128) : null
  const messageId = typeof data.message_id === 'string' ? data.message_id.slice(0, 512) : null
  const eventCreatedAt = typeof event.created_at === 'string' ? event.created_at.slice(0, 64) : null
  const result = await env.AUTH_DB.prepare(`
    INSERT OR IGNORE INTO resend_webhook_events
      (svix_id, event_type, email_id, message_id, event_created_at)
    VALUES (?, ?, ?, ?, ?)
  `).bind(svixId.slice(0, 256), eventType, emailId, messageId, eventCreatedAt).run()
  return Number(result.meta?.changes ?? 0) > 0
}

async function handleOtyaResendWebhook(request: Request, env: ProductionEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== '/internal/webhooks/resend') return null
  if (request.method !== 'POST') return authError('Method not allowed', 405)
  const serviceToken = await resolveSecretStoreValue(env.RESEND_WEBHOOK_SERVICE_TOKEN)
  if (request.headers.get('x-otya-service') !== 'oend'
    || !(await matchesInternalServiceSecret(request.headers.get('x-otya-service-token') || '', serviceToken))) {
    return authError('Service not allowed', 403)
  }
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > RESEND_WEBHOOK_MAX_BODY_BYTES) return authError('Webhook payload too large', 413)
  const svixId = request.headers.get('svix-id')?.trim() ?? ''
  const svixTimestamp = request.headers.get('svix-timestamp')?.trim() ?? ''
  const svixSignature = request.headers.get('svix-signature')?.trim() ?? ''
  if (!svixId || !svixTimestamp || !svixSignature || svixId.length > 256) return authError('Webhook signature required', 401)
  const rawBody = await request.text()
  if (new TextEncoder().encode(rawBody).byteLength > RESEND_WEBHOOK_MAX_BODY_BYTES) return authError('Webhook payload too large', 413)

  let secret: string
  try { secret = await getResendWebhookSigningSecret(env) }
  catch (error) {
    console.error('[auth/resend-webhook] signing secret unavailable:', error instanceof Error ? error.name : 'UnknownError')
    return authError('Webhook verification temporarily unavailable', 503)
  }
  if (!(await verifyResendWebhookSignature(rawBody, svixId, svixTimestamp, svixSignature, secret))) {
    return authError('Invalid webhook signature', 401)
  }

  let event: Record<string, unknown>
  try {
    const parsed = JSON.parse(rawBody)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return authError('Invalid webhook JSON', 400)
    event = parsed as Record<string, unknown>
  } catch { return authError('Invalid webhook JSON', 400) }
  const eventType = typeof event.type === 'string' ? event.type : ''
  if (!RESEND_OPERATIONAL_EVENTS.has(eventType)) {
    return new Response(JSON.stringify({ ok: true, ignored: true }), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  }

  let claimed: boolean
  try { claimed = await claimResendWebhookEvent(env, svixId, event) }
  catch (error) {
    console.error('[auth/resend-webhook] event persistence failed:', error instanceof Error ? error.name : 'UnknownError')
    return authError('Webhook persistence temporarily unavailable', 503)
  }
  try {
    env.ANALYTICS?.writeDataPoint?.({
      blobs: ['resend_webhook', eventType, claimed ? 'accepted' : 'duplicate'],
      doubles: [Date.now()],
      indexes: [typeof (event.data as Record<string, unknown> | undefined)?.email_id === 'string'
        ? String((event.data as Record<string, unknown>).email_id).slice(0, 128)
        : 'none'],
    })
  } catch (error) {
    console.error('[auth/resend-webhook] analytics write failed:', error instanceof Error ? error.name : 'UnknownError')
  }
  return new Response(JSON.stringify({ ok: true, duplicate: !claimed }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

async function ensureIdentitySchema(env: ProductionEnv): Promise<Response | null> {
  try {
    if (!identitySchemaReady) {
      identitySchemaReady = assertSchemaReady(env.AUTH_DB).catch(error => {
        identitySchemaReady = null
        throw error
      })
    }
    await identitySchemaReady
    return null
  } catch (error) {
    console.error('[auth] Identity schema unavailable:', (error as Error)?.message)
    return authError('Otya Account is temporarily unavailable. Please try again shortly.', 503, 'AUTH_SCHEMA_UNAVAILABLE')
  }
}

async function ensureAccountEmailOtpSchema(env: ProductionEnv): Promise<Response | null> {
  try {
    if (!accountEmailOtpSchemaReady) {
      accountEmailOtpSchemaReady = assertAccountEmailOtpSchemaReady(env.AUTH_DB).catch(error => {
        accountEmailOtpSchemaReady = null
        throw error
      })
    }
    await accountEmailOtpSchemaReady
    return null
  } catch (error) {
    console.error('[auth] Account OTP schema unavailable:', (error as Error)?.name)
    return authError('Account verification is temporarily unavailable. Please try again shortly.', 503, 'ACCOUNT_OTP_SCHEMA_UNAVAILABLE')
  }
}

async function ensureEmailLoginOtpSchema(env: ProductionEnv): Promise<Response | null> {
  try {
    if (!emailLoginOtpSchemaReady) {
      emailLoginOtpSchemaReady = assertEmailLoginOtpSchemaReady(env.AUTH_DB).catch(error => {
        emailLoginOtpSchemaReady = null
        throw error
      })
    }
    await emailLoginOtpSchemaReady
    return null
  } catch (error) {
    console.error('[auth] Email OTP schema unavailable:', (error as Error)?.message)
    return authError('Email sign-in is temporarily unavailable. Please try again shortly.', 503, 'EMAIL_OTP_SCHEMA_UNAVAILABLE')
  }
}

function createsIdentitySession(request: Request, url: URL): boolean {
  return request.method === 'POST' && ['/auth/register', '/auth/login', '/auth/google'].includes(url.pathname)
}

async function verifiedGooglePayload(request: Request, env: ProductionEnv): Promise<GoogleTokenPayload | Response> {
  const audiences = configuredGoogleAudiences(env)
  if (audiences.size === 0) return googleError('Google auth not configured', 503)

  let body: Record<string, unknown>
  try { body = await request.clone().json() as Record<string, unknown> }
  catch { return googleError('Invalid JSON body', 400) }

  const idToken = body.id_token
  if (typeof idToken !== 'string' || !idToken) return googleError('id_token is required', 400)

  try {
    const response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(GOOGLE_VERIFY_TIMEOUT_MS),
      },
    )
    if (!response.ok) return googleError('Invalid Google ID token', 401)

    const payload = await response.json() as GoogleTokenPayload
    const verifiedEmail = payload.email_verified === true || payload.email_verified === 'true'
    const issuerOk = payload.iss === 'accounts.google.com' || payload.iss === 'https://accounts.google.com'
    const expiry = Number(payload.exp ?? 0)
    const now = Math.floor(Date.now() / 1000)

    if (!payload.sub || !isAllowedGoogleAudience(payload.aud, env) || !issuerOk || !Number.isFinite(expiry) || expiry <= now || !verifiedEmail || !payload.email) {
      return googleError('Google account verification failed', 401)
    }
    return payload
  } catch {
    return googleError('Google verification service unavailable', 503)
  }
}

async function normalizeAccountResponse(response: Response, env: ProductionEnv): Promise<Response> {
  if (!response.ok) return response
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) return response

  let data: Record<string, unknown>
  try { data = await response.clone().json() as Record<string, unknown> }
  catch { return response }

  const user = data.user
  if (!user || typeof user !== 'object' || Array.isArray(user)) return response
  const account = user as Record<string, unknown>
  const id = typeof account.id === 'string' ? account.id : ''
  if (!id) return response

  const hasPublicId = typeof account.otya_id === 'string' && account.otya_id.length > 0
  const hasUsername = typeof account.username === 'string' && account.username.length > 0
  if (hasPublicId && hasUsername) return response

  try {
    let normalizedData: Record<string, unknown> = data

    // Keep the immutable public OTYA ID normalization contract unchanged.
    // Username is additive and is resolved independently so an older schema can
    // never turn a successful sign-in into an outage during rollout.
    if (!hasPublicId) {
      const row = await env.AUTH_DB.prepare(
        'SELECT otya_id FROM users WHERE id = ? LIMIT 1',
      ).bind(id).first<{ otya_id?: string | null }>()
      if (row?.otya_id) {
        normalizedData = { ...data, user: { ...account, otya_id: row.otya_id } }
      }
    }

    if (!hasUsername) {
      try {
        const usernameRow = await env.AUTH_DB.prepare(
          'SELECT username FROM users WHERE id = ? LIMIT 1',
        ).bind(id).first<{ username?: string | null }>()
        if (usernameRow?.username) {
          const normalizedUser = normalizedData.user as Record<string, unknown>
          normalizedData = { ...normalizedData, user: { ...normalizedUser, username: usernameRow.username } }
        }
      } catch (error) {
        console.error('[auth] Could not attach OTYA username:', (error as Error)?.message)
      }
    }

    if (normalizedData === data) return response
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'no-store')
    return new Response(JSON.stringify(normalizedData), {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  } catch (error) {
    console.error('[auth] Could not attach public OTYA identity:', (error as Error)?.message)
    return response
  }
}

async function audited(request: Request, response: Response, env: ProductionEnv): Promise<Response> {
  return withAuthSecurityEvent(request, response, env)
}

export default {
  async scheduled(_controller: ScheduledController, env: ProductionEnv, context: ExecutionContext): Promise<void> {
    if (!env.AUTH_DB) throw new Error('OID auth database binding is unavailable for OTP quota cleanup')
    context.waitUntil(Promise.all([
      cleanupExpiredMcpOauth(env),
      cleanupOtpRateLimits({ AUTH_DB: env.AUTH_DB }),
      cleanupAccountEmailOtps(env),
      cleanupExpiredPhoneVerificationChallenges({ AUTH_DB: env.AUTH_DB }),
      inspectEgoSmsReadiness(env).then(status => {
        if (status) console.info(JSON.stringify({ event: 'egosms-readiness', ...status }))
      }).catch(() => { console.warn('[auth/egosms] readiness check unavailable') }),
    ]).then(() => undefined))
  },

  async fetch(request: Request, env: ProductionEnv): Promise<Response> {
    const url = new URL(request.url)

    const appwriteWebhook = await handleAppwriteWebhook(request, env, async event => {
      await env.AUTH_DB.prepare(
        'INSERT OR IGNORE INTO appwrite_delivery_receipts (delivery_id, message_id, provider_status) VALUES (?, ?, ?)',
      ).bind(event.deliveryId, event.messageId, event.status).run()
    })
    if (appwriteWebhook) return appwriteWebhook

    const appwriteSession = await handleAppwriteSession(request, env, {
      authorize: request => authorizeAppwriteBridgeRequest(request, {
        async verifyBearer(token) {
          return (await verifyJwt(token, env.AUTH_JWT_SECRET))?.sub ?? null
        },
        // The production miniapp wrapper hashes raw refresh credentials before
        // accessing KV; a revoked or unrelated refresh token fails.
        refreshOwner: refresh => env.AUTH_KV.get('rt:' + refresh),
        async eligibleAccount(subject) {
          const user = await getUserById(env.AUTH_DB, subject)
          return Boolean(user && (user.is_verified === 1 || user.phone_verified_at))
        },
      }),
      reserve: subject => bump(env, 'appwrite-bridge:' + subject, 6, 60),
    })
    if (appwriteSession) return appwriteSession

    const clientReceiptIdentity = await handleClientReceiptIdentity(request, env, {
      async authenticate(request) {
        const header = request.headers.get('authorization') ?? ''
        if (!header.startsWith('Bearer ') || header.length > 8192) return null
        const claims = await verifyJwt(header.slice(7), env.AUTH_JWT_SECRET)
        return claims?.sub ? getUserById(env.AUTH_DB, claims.sub) : null
      },
      authenticateService: async (provided, secret) => matchesInternalServiceSecret(provided, await resolveSecretStoreValue(secret)),
      reserve: actor => bump(env, 'atlas-receipt-recipient:' + actor, 60, 60),
      read: readBoundedJsonObject,
      async findPhoneOwners(phone) {
        const result = await env.AUTH_DB.prepare(
          'SELECT id,email,is_verified,phone_number,phone_verified_at,phone_verification_method FROM users WHERE phone_number = ? LIMIT 2',
        ).bind(phone).all<import('./db').UserRow>()
        if (!Array.isArray(result.results)) throw new Error('Identity lookup unavailable')
        return result.results
      },
    })
    if (clientReceiptIdentity) return clientReceiptIdentity

    const mcpOauthResponse = await handleMcpOauthRequest(request, env)
    if (mcpOauthResponse) return audited(request, mcpOauthResponse, env)

    const egoSmsWebhookResponse = await handleEgoSmsDeliveryWebhook(request, env)
    if (egoSmsWebhookResponse) return egoSmsWebhookResponse

    const accountEventResponse = await handleOpointStaffAccountEvent(request, env)
    if (accountEventResponse) return accountEventResponse
    const invitationResponse = await handleOpointStaffInvitation(request, env)
    if (invitationResponse) return invitationResponse
    const oendReport = await handleOEndOperationalMail(request, env, {
      authenticate: async (provided, secret) => matchesInternalServiceSecret(provided, await resolveSecretStoreValue(secret)),
      read: readBoundedJsonObject,
      reserve: purpose => bump(env, 'oend-operational-mail:' + purpose, 20, 3600),
      send: mail => sendResendEmail(env.RESEND_API_KEY, mail, env.OTYA_EMAIL_TRANSPORT),
    })
    if (oendReport) return oendReport
    const opsEmailResponse = await handleOtyaNextOpsEmail(request, env)
    if (opsEmailResponse) return opsEmailResponse
    const supportEmailResponse = await handleOtyaSupportReply(request, env)
    if (supportEmailResponse) return supportEmailResponse
    const resendWebhookResponse = await handleOtyaResendWebhook(request, env)
    if (resendWebhookResponse) return resendWebhookResponse

    if (url.pathname.startsWith('/auth/admin/')) {
      const response = await handleAdminMfa(request, env)
      if (response) return audited(request, response, env)
    }

    if (url.pathname.startsWith('/auth/telegram/')) {
      return audited(request, new Response(JSON.stringify({
        error: 'Telegram authentication is disabled. Telegram is for announcements, release posts and notifications only.',
        code: 'TELEGRAM_AUTH_DISABLED',
      }), { status: 410, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } }), env)
    }

    const googleLinkResponse = await handleGoogleLink(request, env)
    if (googleLinkResponse) return audited(request, googleLinkResponse, env)

    const secureAccountResponse = await handleSecureAccountRoute(request, env)
    if (secureAccountResponse) return audited(request, secureAccountResponse, env)

    const securePhoneResponse = await handleSecurePhoneRoute(request, env)
    if (securePhoneResponse) return audited(request, securePhoneResponse, env)

    if (
      request.method === 'POST'
      && ['/auth/login/otp/request', '/auth/login/otp/verify'].includes(url.pathname)
    ) {
      const identitySchemaError = await ensureIdentitySchema(env)
      if (identitySchemaError) return audited(request, identitySchemaError, env)
      const otpSchemaError = await ensureEmailLoginOtpSchema(env)
      if (otpSchemaError) return audited(request, otpSchemaError, env)
    }

    if (request.method === 'POST' && ['/auth/register', '/auth/forgot-password', '/auth/reset-password', '/auth/send-verification', '/auth/verify-email'].includes(url.pathname)) {
      const schemaError = await ensureIdentitySchema(env) ?? await ensureAccountEmailOtpSchema(env)
      if (schemaError) return audited(request, schemaError, env)
    }
    const secureOtpResponse = await handleSecureOtpRoute(request, env)
    if (secureOtpResponse) return audited(request, secureOtpResponse, env)

    if (createsIdentitySession(request, url)) {
      const schemaError = await ensureIdentitySchema(env)
      if (schemaError) return audited(request, schemaError, env)
    }

    if (request.method === 'POST' && url.pathname === '/auth/google') {
      const googlePayload = await verifiedGooglePayload(request, env)
      if (googlePayload instanceof Response) return audited(request, googlePayload, env)
      const requestEnv = {
        ...env,
        GOOGLE_CLIENT_ID: googlePayload.aud,
        PREVERIFIED_GOOGLE_PAYLOAD: googlePayload,
        EMAIL: undefined,
      }
      const response = await authWorker.fetch(request, requestEnv as Parameters<typeof authWorker.fetch>[1])
      if (response.ok) {
        await deliverNewDeviceAlert(request, response, env).catch(error => {
          console.error('[auth/email] Google new-device alert failed:', error instanceof Error ? error.name : 'UnknownError')
        })
      }
      const normalized = await normalizeAccountResponse(response, env)
      return audited(request, normalized, env)
    }

    const compatibilityEnv = { ...env, EMAIL: undefined, PRODUCTION_EMAIL_OTP: true }
    const response = await authWorker.fetch(request, compatibilityEnv as Parameters<typeof authWorker.fetch>[1])

    if (request.method === 'POST' && url.pathname === '/auth/register' && response.ok) {
      // Production registration owns the verification code. The compatibility
      // worker skips its legacy KV code and email; the Resend pipeline owns the challenge.
      await deliverRegistrationEmails(response, env).catch(error => {
        console.error('[auth/email] Registration verification delivery failed:', error instanceof Error ? error.name : 'UnknownError')
      })
    }

    if (request.method === 'POST' && ['/auth/login', '/auth/login/otp/verify'].includes(url.pathname) && response.ok) {
      await deliverNewDeviceAlert(request, response, env).catch(error => {
        console.error('[auth/email] Sign-in new-device alert failed:', error instanceof Error ? error.name : 'UnknownError')
      })
    }

    const normalized = await normalizeAccountResponse(response, env)
    return audited(request, normalized, env)
  },
}
