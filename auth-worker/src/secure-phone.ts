import { generateOtp, verifyJwt } from './crypto'
import { readBoundedJsonObject, readBoundedJsonObjectResult } from './bounded-json'
import { getUserById, type D1Database, type D1Statement } from './db'
import { assertEgoSmsSendConfigured, EgoSmsConfigurationError, EgoSmsRejectedError, isEgoSmsCallbackToken, resolveEgoSmsSecret, sendEgoSms, EGOSMS_TRACKING_CODE_RE, UGANDA_E164_PHONE_RE, type EgoSmsEnv } from './egosms'

interface RateLimitBinding { limit(input: { key: string; delta?: number }): Promise<{ success: boolean }> }
interface BatchDb extends D1Database {
  batch(statements: D1Statement[]): Promise<Array<{ meta?: { changes?: number } }>>
}
export interface SecurePhoneEnv extends EgoSmsEnv {
  AUTH_DB: D1Database
  AUTH_JWT_SECRET: string
  AUTH_EDGE_RATE_LIMITER?: RateLimitBinding
  OID_SHARED_PHONE_VERIFICATION_ENABLED?: string | boolean
  EGOSMS_DAILY_SEND_LIMIT?: string
  OPOINT_PHONE_SERVICE_TOKEN?: string | { get(): Promise<string> }
  OID_GUEST_RECEIPT_SMS_ENABLED?: string | boolean
  ATLAS_GUEST_NOTICE_SERVICE_TOKEN?: string | { get(): Promise<string> }
}

const OTP_TTL_SECONDS = 10 * 60
const RESEND_COOLDOWN_SECONDS = 60
const MAX_SENDS_PER_USER = 3
const MAX_SENDS_PER_PHONE = 3
const MAX_SENDS_PER_IP = 12
const DEFAULT_DAILY_SEND_LIMIT = 10
const MAX_DAILY_SEND_LIMIT = 10_000
const DAILY_WINDOW_SECONDS = 24 * 60 * 60
const MAX_ATTEMPTS = 5
const DELIVERY_RECEIPT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000
const DELIVERY_RECEIPT_CLEANUP_BATCH = 500
const CODE_RE = /^[A-Z][0-9]{4}$/

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } })
}
// A provider-wide quota complements per-account, recipient and IP quotas.
function dailySendLimit(env: SecurePhoneEnv): number | null {
  const raw = env.EGOSMS_DAILY_SEND_LIMIT
  if (raw === undefined) return DEFAULT_DAILY_SEND_LIMIT
  if (!/^\d{1,5}$/.test(raw)) return null
  const limit = Number(raw)
  return limit >= 1 && limit <= MAX_DAILY_SEND_LIMIT ? limit : null
}
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map(byte => byte.toString(16).padStart(2, '0')).join('')
}
function clientIp(request: Request): string { return request.headers.get('CF-Connecting-IP') ?? 'unknown' }
async function hmac(env: SecurePhoneEnv, value: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.AUTH_JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value))
  return 'hmac-sha256:' + toHex(new Uint8Array(digest))
}
/** Atomic D1 counter; identifiers are HMACed before being persisted. */
async function bump(env: SecurePhoneEnv, scope: string, max: number, ttl: number): Promise<boolean> {
  const bucket = await hmac(env, 'otya-otp-rate-limit:' + scope)
  const now = Math.floor(Date.now() / 1000)
  const cutoff = now - ttl
  const row = await env.AUTH_DB.prepare(`
    INSERT INTO auth_otp_rate_limits (bucket_key, window_started_at, request_count)
    VALUES (?, ?, 1)
    ON CONFLICT(bucket_key) DO UPDATE SET
      window_started_at = CASE WHEN auth_otp_rate_limits.window_started_at <= ? THEN excluded.window_started_at ELSE auth_otp_rate_limits.window_started_at END,
      request_count = CASE WHEN auth_otp_rate_limits.window_started_at <= ? THEN 1 ELSE auth_otp_rate_limits.request_count + 1 END,
      updated_at = datetime('now')
    WHERE auth_otp_rate_limits.window_started_at <= ? OR auth_otp_rate_limits.request_count < ?
    RETURNING request_count
  `).bind(bucket, now, cutoff, cutoff, cutoff, max).first<{ request_count: number }>()
  return row !== null
}
async function burstAllowed(request: Request, env: SecurePhoneEnv, path: string): Promise<boolean> {
  if (!env.AUTH_EDGE_RATE_LIMITER) return true
  try { return (await env.AUTH_EDGE_RATE_LIMITER.limit({ key: `secure-phone:${path}:${clientIp(request)}` })).success }
  catch (error) {
    console.error('[auth/phone] Edge rate limiter unavailable:', error instanceof Error ? error.name : 'UnknownError')
    return true
  }
}
async function userForRequest(request: Request, env: SecurePhoneEnv) {
  const header = request.headers.get('Authorization')
  if (!header?.startsWith('Bearer ')) return null
  const claims = await verifyJwt(header.slice(7), env.AUTH_JWT_SECRET)
  return claims?.sub ? getUserById(env.AUTH_DB, claims.sub) : null
}
async function digest(env: SecurePhoneEnv, userId: string, phone: string, code: string): Promise<string> {
  return hmac(env, `otya-otp:phone-verify:${userId}:${phone}:${code.toUpperCase()}`)
}
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return mismatch === 0
}

export async function cleanupExpiredPhoneVerificationChallenges(
  env: Pick<SecurePhoneEnv, 'AUTH_DB'>,
  now = Date.now(),
): Promise<void> {
  // Keep expired challenges for a short reconciliation window, then remove
  // phone numbers and provider references from the challenge table.
  const cutoff = new Date(now - 24 * 60 * 60 * 1000).toISOString()
  await env.AUTH_DB.prepare(`
    DELETE FROM phone_verification_challenges
    WHERE datetime(expires_at) < datetime(?)
       OR datetime(created_at) < datetime(?)
  `).bind(cutoff, cutoff).run()
  // Receipts are delivery diagnostics, not account-ownership evidence. Keep a
  // short reconciliation window, then prune the indexed rows in bounded batches.
  const receiptCutoff = new Date(now - DELIVERY_RECEIPT_RETENTION_MS).toISOString()
  await env.AUTH_DB.prepare(`
    DELETE FROM egosms_delivery_receipts WHERE tracking_code IN (
      SELECT tracking_code FROM egosms_delivery_receipts
      WHERE received_at < datetime(?) ORDER BY received_at LIMIT ?
    )
  `).bind(receiptCutoff, DELIVERY_RECEIPT_CLEANUP_BATCH).run()
}

/**
 * EgoSMS delivery webhook. The unguessable query token is stored only in
 * Cloudflare Secrets Store; OID observability redacts query strings.
 */
export async function handleEgoSmsDeliveryWebhook(
  request: Request,
  env: SecurePhoneEnv,
): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== '/internal/webhooks/egosms') return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const expectedToken = await resolveEgoSmsSecret(env.EGOSMS_WEBHOOK_PATH_TOKEN)
  const tokens = url.searchParams.getAll('token')
  const suppliedToken = tokens[0] ?? ''
  if (tokens.length !== 1 || !expectedToken || !isEgoSmsCallbackToken(expectedToken)
    || !constantTimeEqual(suppliedToken, expectedToken)) {
    return json({ error: 'Webhook authentication failed' }, 401)
  }

  const parsed = await readBoundedJsonObjectResult(request, 4096)
  if (!parsed.ok) return parsed.error === 'too-large'
    ? json({ error: 'Webhook payload too large' }, 413)
    : json({ error: 'Invalid webhook JSON' }, 400)
  const body = parsed.value

  const trackingCode = typeof body.MsgFollowUpUniqueCode === 'string'
    ? body.MsgFollowUpUniqueCode.trim()
    : ''
  const number = typeof body.number === 'string' ? body.number.trim() : ''
  const providerStatus = typeof body.Status === 'string' ? body.Status.trim().slice(0, 64) : ''
  const deliveryDateRaw = typeof body.deliveryDate === 'string' ? body.deliveryDate.trim() : ''
  const deliveryDateMs = deliveryDateRaw ? Date.parse(deliveryDateRaw) : Number.NaN
  const deliveryDate = Number.isFinite(deliveryDateMs)
    ? new Date(deliveryDateMs).toISOString()
    : null

  if (!EGOSMS_TRACKING_CODE_RE.test(trackingCode)
    || !/^256[0-9]{9}$/.test(number)
    || !providerStatus) {
    return json({ error: 'Invalid delivery report fields' }, 400)
  }

  const normalizedStatus = ['success', 'delivered'].includes(providerStatus.toLowerCase())
    ? 'DELIVERED'
    : ['failed', 'failure', 'undelivered', 'rejected'].includes(providerStatus.toLowerCase())
      ? 'FAILED'
      : 'UNKNOWN'
  const recipientDigest = await hmac(env, `egosms-delivery-recipient:${number}`)

  try {
    // The receipt and any matching challenge must commit together. An early
    // authentic receipt may have no challenge tracking code yet; retain it
    // for the existing post-send reconciliation rather than dropping it.
    const db = env.AUTH_DB as BatchDb
    if (typeof db.batch !== 'function') return json({ error: 'Webhook persistence unavailable' }, 503)
    const results = await db.batch([
      db.prepare(`
      INSERT INTO egosms_delivery_receipts
        (tracking_code, recipient_digest, provider_status, provider_delivery_at, received_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(tracking_code) DO UPDATE SET
        provider_status=CASE
          WHEN egosms_delivery_receipts.provider_status='DELIVERED' THEN 'DELIVERED'
          WHEN egosms_delivery_receipts.provider_status='FAILED' AND excluded.provider_status='UNKNOWN' THEN 'FAILED'
          ELSE excluded.provider_status
        END,
        provider_delivery_at=CASE
          WHEN egosms_delivery_receipts.provider_status='DELIVERED'
            THEN COALESCE(egosms_delivery_receipts.provider_delivery_at, CASE WHEN excluded.provider_status='DELIVERED' THEN excluded.provider_delivery_at END)
          WHEN egosms_delivery_receipts.provider_status='FAILED' AND excluded.provider_status='UNKNOWN'
            THEN egosms_delivery_receipts.provider_delivery_at
          WHEN egosms_delivery_receipts.provider_status<>excluded.provider_status
            THEN excluded.provider_delivery_at
          ELSE COALESCE(excluded.provider_delivery_at, egosms_delivery_receipts.provider_delivery_at)
        END,
        received_at=datetime('now')
      WHERE egosms_delivery_receipts.recipient_digest=excluded.recipient_digest
    `).bind(trackingCode, recipientDigest, normalizedStatus, deliveryDate),

      db.prepare(`
      UPDATE phone_verification_challenges
      SET delivery_status=(
            SELECT provider_status FROM egosms_delivery_receipts
            WHERE tracking_code=? AND recipient_digest=?
          ),
          delivery_at=(
            SELECT provider_delivery_at FROM egosms_delivery_receipts
            WHERE tracking_code=? AND recipient_digest=?
          )
      WHERE provider_tracking_code=? AND replace(phone_number, '+', '')=?
        AND EXISTS (SELECT 1 FROM egosms_delivery_receipts
          WHERE tracking_code=phone_verification_challenges.provider_tracking_code AND recipient_digest=?)
    `).bind(trackingCode, recipientDigest, trackingCode, recipientDigest, trackingCode, number, recipientDigest),
    ])

    // Only fixed, non-identifying values are logged after an authenticated
    // delivery report commits. Never log the callback URL, provider payload,
    // tracking code, recipient digest, phone number or challenge identifier.
    const receiptChanges = results[0]?.meta?.changes
    const challengeChanges = results[1]?.meta?.changes
    const outcome = receiptChanges === 0 ? 'recipient-mismatch'
      : receiptChanges === 1 && challengeChanges === 1 ? 'correlated'
      : receiptChanges === 1 && challengeChanges === 0 ? 'stored-unmatched' : 'unknown'
    console.info(JSON.stringify({ event: 'egosms-delivery-report', outcome, reportedStatus: normalizedStatus }))

    // Acknowledge quickly; no customer-facing action is performed in the webhook.
    return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[auth/egosms-webhook] receipt persistence failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Webhook persistence unavailable' }, 503)
  }
}

async function handleSecurePhoneRequest(request: Request, env: SecurePhoneEnv, path: string, shared = false): Promise<Response | null> {
  if (path !== '/auth/phone/request' && path !== '/auth/phone/verify') return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!(await burstAllowed(request, env, path))) return json({ error: 'Too many requests. Try again shortly.' }, 429)

  const user = await userForRequest(request, env)
  if (!user) return json({ error: 'Sign in to Otya first.' }, 401)
  // Email is the ordinary identity channel; even the private Atlas path
  // cannot initiate a paid SMS before the account's email is verified.
  if (user.is_verified !== 1) return json({ error: 'Verify your Otya account email before adding a phone number.' }, 403)
  if (shared && !(env.OID_SHARED_PHONE_VERIFICATION_ENABLED === true || env.OID_SHARED_PHONE_VERIFICATION_ENABLED === 'true')) return json({ error: 'Phone verification is temporarily unavailable. Try again later.' }, 503)
  if (path === '/auth/phone/request' && !(env.EGOSMS_ENABLED === true || env.EGOSMS_ENABLED === 'true')) {
    return json({ error: 'Phone verification is temporarily unavailable. Try again later.' }, 503)
  }

  if (path === '/auth/phone/request') {
    const body = await readBoundedJsonObject(request, 4096)
    if (!body) return json({ error: 'Invalid JSON body' }, 400)
    let phone = typeof body.phone_number === 'string' ? body.phone_number.trim() : ''
    if (shared) {
      // Accept familiar Uganda local and international forms; persist one canonical E.164 value.
      phone = phone.replace(/[ ()-]/g, '')
      if (/^0[0-9]{9}$/.test(phone)) phone = '+256' + phone.slice(1)
      else if (/^256[0-9]{9}$/.test(phone)) phone = '+' + phone
    }
    if (!UGANDA_E164_PHONE_RE.test(phone)) return json({ error: 'Enter a valid Uganda phone number in +256 format.' }, 400)
    if (user.phone_verified_at && user.phone_number === phone) return json({ ok: true, status: 'already_verified' })
    if (user.phone_verified_at) return json({ error: 'Changing a verified phone number requires account recovery.', code: 'PHONE_CHANGE_REQUIRES_RECOVERY' }, 409)

    const existing = await env.AUTH_DB.prepare('SELECT id FROM users WHERE phone_number=? AND id<>? LIMIT 1')
      .bind(phone, user.id).first<{ id: string }>()
    if (existing) return json({ error: 'This phone number cannot be used for this account.', code: 'PHONE_NUMBER_UNAVAILABLE' }, 409)

    // Fixed local configuration failures must not consume customer cooldowns,
    // hourly limits or the provider budget, nor replace an in-flight code.
    const dailyLimit = dailySendLimit(env)
    if (dailyLimit === null) return json({ error: 'Phone verification is temporarily unavailable.' }, 503)
    try { await assertEgoSmsSendConfigured(env) }
    catch { return json({ error: 'Phone verification is temporarily unavailable. Try again later.' }, 503) }

    // Reserve a resend window before counting hourly sends or replacing the current code.
    // The database counter is atomic across Worker isolates.
    if (!(await bump(env, `phone-send-cooldown:${user.id}`, 1, RESEND_COOLDOWN_SECONDS))) {
      return json({ error: 'Please wait before requesting another code. Your current code may still arrive.', code: 'PHONE_RESEND_COOLDOWN', retry_after: RESEND_COOLDOWN_SECONDS }, 429)
    }

    const [byUser, byPhone, byIp] = await Promise.all([
      bump(env, `phone-send-user:${user.id}`, MAX_SENDS_PER_USER, 3600),
      bump(env, `phone-send-number:${phone}`, MAX_SENDS_PER_PHONE, 3600),
      bump(env, `phone-send-ip:${clientIp(request)}`, MAX_SENDS_PER_IP, 3600),
    ])
    if (!byUser || !byPhone || !byIp) return json({ error: 'Too many verification messages requested. Try again later.' }, 429)

    // Reserve before any possible provider submission. Unknown and rejected
    // outcomes still count, so an attacker cannot bypass the shared spend cap.
    if (!(await bump(env, 'egosms-provider-send-budget', dailyLimit, DAILY_WINDOW_SECONDS))) {
      return json({ error: 'Phone verification is temporarily unavailable. Try again later.' }, 429)
    }

    const challengeId = crypto.randomUUID()
    const code = generateOtp()
    const codeDigest = await digest(env, user.id, phone, code)
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString()
    try {
      await env.AUTH_DB.prepare(`
        INSERT INTO phone_verification_challenges
          (user_id,challenge_id,phone_number,code_digest,attempt_count,expires_at,status,provider_status,created_at)
        VALUES (?,?,?,?,0,?,'PENDING','NOT_SENT',datetime('now'))
        ON CONFLICT(user_id) DO UPDATE SET
          challenge_id=excluded.challenge_id,phone_number=excluded.phone_number,
          code_digest=excluded.code_digest,attempt_count=0,expires_at=excluded.expires_at,
          status='PENDING',provider_status='NOT_SENT',provider_tracking_code=NULL,
          delivery_status='PENDING',delivery_at=NULL,
          created_at=datetime('now'),consumed_at=NULL
      `).bind(user.id, challengeId, phone, codeDigest, expiresAt).run()
    } catch (error) {
      console.error('[auth/phone] Challenge persistence failed:', error instanceof Error ? error.name : 'UnknownError')
      return json({ error: 'Phone verification is temporarily unavailable.' }, 503)
    }

    const message = `Otya: Your verification code is ${code}. It expires in 10 minutes. Never share it.`
    try {
      const sent = await sendEgoSms(env, phone, message)
      await env.AUTH_DB.prepare(`UPDATE phone_verification_challenges
        SET provider_status='ACCEPTED',provider_tracking_code=?,
            delivery_status=COALESCE((
              SELECT provider_status FROM egosms_delivery_receipts
              WHERE tracking_code=? AND recipient_digest=?
            ), delivery_status),
            delivery_at=COALESCE((
              SELECT provider_delivery_at FROM egosms_delivery_receipts
              WHERE tracking_code=? AND recipient_digest=?
            ), delivery_at)
        WHERE user_id=? AND challenge_id=? AND status='PENDING'`)
        .bind(
          sent.trackingCode,
          sent.trackingCode, await hmac(env, `egosms-delivery-recipient:${phone.slice(1)}`),
          sent.trackingCode, await hmac(env, `egosms-delivery-recipient:${phone.slice(1)}`),
          user.id, challengeId,
        ).run()
      return json({ ok: true, status: 'accepted', expires_in: OTP_TTL_SECONDS }, 202)
    } catch (error) {
      if (error instanceof EgoSmsRejectedError) {
        await env.AUTH_DB.prepare(`UPDATE phone_verification_challenges SET status='FAILED',provider_status='FAILED'
          WHERE user_id=? AND challenge_id=? AND status='PENDING'`).bind(user.id, challengeId).run()
        return json({ error: 'We could not send the verification message. Try again later.' }, 502)
      }
      if (error instanceof EgoSmsConfigurationError) {
        await env.AUTH_DB.prepare(`UPDATE phone_verification_challenges SET status='FAILED',provider_status='DISABLED'
          WHERE user_id=? AND challenge_id=? AND status='PENDING'`).bind(user.id, challengeId).run()
        return json({ error: 'Phone verification is temporarily unavailable. Try again later.' }, 503)
      }
      // No blind retry: a timeout may occur after EgoSMS accepted the request.
      await env.AUTH_DB.prepare(`UPDATE phone_verification_challenges SET provider_status='UNKNOWN'
        WHERE user_id=? AND challenge_id=? AND status='PENDING'`).bind(user.id, challengeId).run()
      console.error('[auth/phone] EgoSMS outcome unknown; automatic retry is suppressed')
      return json({ ok: true, status: 'unknown', message: 'We could not confirm whether the message was sent. Check your phone before requesting another code.' }, 202)
    }
  }

  const body = await readBoundedJsonObject(request, 4096)
  if (!body) return json({ error: 'Invalid JSON body' }, 400)
  const code = typeof body.otp === 'string' ? body.otp.trim().toUpperCase() : ''
  if (!CODE_RE.test(code)) return json({ error: 'Invalid or expired verification code.', code: 'PHONE_CODE_INVALID' }, 401)
  const challenge = await env.AUTH_DB.prepare(`
    SELECT challenge_id,phone_number,code_digest,attempt_count,status,provider_status,expires_at
    FROM phone_verification_challenges WHERE user_id=? LIMIT 1
  `).bind(user.id).first<{
    challenge_id: string; phone_number: string; code_digest: string;
    attempt_count: number; status: string; provider_status: string; expires_at: string;
  }>()
  if (!challenge || challenge.status !== 'PENDING' || !['ACCEPTED','UNKNOWN'].includes(challenge.provider_status) || Date.parse(challenge.expires_at) <= Date.now()
      || challenge.attempt_count >= MAX_ATTEMPTS) return json({ error: 'Invalid or expired verification code.', code: 'PHONE_CODE_INVALID' }, 401)

  if (!(await bump(env, `phone-verify-user:${user.id}`, MAX_ATTEMPTS, 600))) {
    return json({ error: 'Too many verification attempts. Request a new code later.' }, 429)
  }
  const expected = await digest(env, user.id, challenge.phone_number, code)
  if (!constantTimeEqual(expected, challenge.code_digest)) {
    await env.AUTH_DB.prepare(`UPDATE phone_verification_challenges
      SET attempt_count=attempt_count+1,
          status=CASE WHEN attempt_count+1>=? THEN 'LOCKED' ELSE status END
      WHERE user_id=? AND challenge_id=? AND status='PENDING' AND attempt_count<?`)
      .bind(MAX_ATTEMPTS, user.id, challenge.challenge_id, MAX_ATTEMPTS).run()
    return json({ error: 'Invalid or expired verification code.', code: 'PHONE_CODE_INVALID' }, 401)
  }

  const batchDb = env.AUTH_DB as BatchDb
  if (typeof batchDb.batch !== 'function') return json({ error: 'Phone verification is temporarily unavailable.' }, 503)
  const verifiedAt = new Date().toISOString()
  try {
    const results = await batchDb.batch([
      env.AUTH_DB.prepare(`
        UPDATE users SET phone_number=?,phone_verified_at=?,phone_verification_method='egosms',
          updated_at=datetime('now')
        WHERE id=? AND phone_verified_at IS NULL
          AND EXISTS (SELECT 1 FROM phone_verification_challenges c
            WHERE c.user_id=users.id AND c.challenge_id=? AND c.phone_number=?
              AND c.code_digest=? AND c.status='PENDING' AND c.provider_status IN ('ACCEPTED','UNKNOWN') AND c.attempt_count<?
              AND datetime(c.expires_at)>datetime('now'))
      `).bind(challenge.phone_number, verifiedAt, user.id, challenge.challenge_id,
        challenge.phone_number, expected, MAX_ATTEMPTS),
      env.AUTH_DB.prepare(`
        UPDATE phone_verification_challenges SET status='CONSUMED',consumed_at=?
        WHERE user_id=? AND challenge_id=? AND phone_number=? AND code_digest=?
          AND status='PENDING' AND provider_status IN ('ACCEPTED','UNKNOWN') AND attempt_count<? AND datetime(expires_at)>datetime('now')
          AND EXISTS (SELECT 1 FROM users u WHERE u.id=? AND u.phone_number=?
            AND u.phone_verified_at=? AND u.phone_verification_method='egosms')
      `).bind(verifiedAt, user.id, challenge.challenge_id, challenge.phone_number,
        expected, MAX_ATTEMPTS, user.id, challenge.phone_number, verifiedAt),
    ])
    if (Number(results[1]?.meta?.changes ?? 0) !== 1) {
      return json({ error: 'Phone verification could not be completed. Request a new code.', code: 'PHONE_VERIFICATION_CONFLICT' }, 409)
    }
    return json({ ok: true, status: 'verified' })
  } catch (error) {
    // The existing unique phone index prevents two accounts claiming one number.
    console.error('[auth/phone] Atomic phone verification failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Phone verification could not be completed safely.', code: 'PHONE_VERIFICATION_CONFLICT' }, 409)
  }
}

// The transaction notice has a dedicated private capability, not a general
// SMS endpoint. Atlas must authorize the staff duty and reserve the issued
// document first. OID independently verifies the actor and shared spend cap.
async function handleGuestReceiptNotice(request: Request, env: SecurePhoneEnv): Promise<Response> {
  const url = new URL(request.url)
  const unavailable = () => json({error: 'receipt_notice_unavailable'}, 503)
  if (url.origin !== 'https://oid' || url.search || request.method !== 'POST') {
    return json({error: 'service_not_allowed'}, 403)
  }
  const secret = await resolveEgoSmsSecret(env.ATLAS_GUEST_NOTICE_SERVICE_TOKEN)
  const supplied = request.headers.get('x-otya-service-token') || ''
  if (request.headers.get('x-otya-service') !== 'atlas-guest-notices' ||
      secret.length < 32 || secret.length > 512 || !constantTimeEqual(secret, supplied)) {
    return json({error: 'service_not_allowed'}, 403)
  }
  if (!(env.OID_GUEST_RECEIPT_SMS_ENABLED === 'true' || env.OID_GUEST_RECEIPT_SMS_ENABLED === true) ||
      !(env.EGOSMS_ENABLED === 'true' || env.EGOSMS_ENABLED === true)) return unavailable()
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    return json({error: 'invalid_request'}, 400)
  }
  try {
    const actor = await userForRequest(request, env)
    if (!actor || actor.is_verified !== 1 || typeof actor.email !== 'string' || !actor.email.trim()) {
      return json({error: 'verification_required'}, 403)
    }
    const v = await readBoundedJsonObject(request, 1024)
    const id = /^[A-Za-z0-9._:-]{1,128}$/
    if (!v || Object.keys(v).length !== 6 || v.consent !== true ||
        typeof v.company_id !== 'string' || !id.test(v.company_id) ||
        typeof v.branch_id !== 'string' || !id.test(v.branch_id) ||
        typeof v.receipt_id !== 'string' || !id.test(v.receipt_id) ||
        typeof v.phone_number !== 'string' || !/^\+2567\d{8}$/.test(v.phone_number) ||
        typeof v.link_token !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(v.link_token)) {
      return json({error: 'invalid_request'}, 400)
    }
    const limit = dailySendLimit(env)
    if (limit === null) return unavailable()
    await assertEgoSmsSendConfigured(env)
    // No raw phone, link or receipt identifier is stored in rate limits. The
    // separate receipt reservation lasts at least as long as the guest link.
    // Even an ambiguous outcome consumes the reservation and shared budget.
    if (!(await bump(env, 'guest-receipt-once:' + JSON.stringify([v.company_id, v.receipt_id]), 1, 604800))) {
      return json({error: 'notice_already_reserved'}, 409)
    }
    const [number, staff] = await Promise.all([
      bump(env, 'guest-receipt-recipient:' + v.phone_number, 3, DAILY_WINDOW_SECONDS),
      bump(env, 'guest-receipt-staff:' + actor.id, 20, DAILY_WINDOW_SECONDS),
    ])
    if (!number || !staff || !(await bump(env, 'egosms-provider-send-budget', limit, DAILY_WINDOW_SECONDS))) {
      return json({error: 'notice_rate_limited'}, 429)
    }
    const message = 'Otya: Transaction recorded. Keep your printed receipt. View your copy: https://otya.site/receipts#' + v.link_token
    const accepted = await sendEgoSms(env, v.phone_number, message)
    // Correlate using the existing delivery ledger. An early callback is
    // authoritative; do not replace a previously received delivery report.
    const recipient = await hmac(env, 'egosms-delivery-recipient:' + v.phone_number.slice(1))
    await env.AUTH_DB.prepare(`
      INSERT INTO egosms_delivery_receipts (tracking_code,recipient_digest,provider_status)
      VALUES (?,?,'UNKNOWN') ON CONFLICT(tracking_code) DO NOTHING
    `).bind(accepted.trackingCode, recipient).run()
    return json({ok: true, status: 'accepted'}, 202)
  } catch {
    // No retry, no arbitrary message, and no phone/token/provider metadata in
    // responses or logs. Acceptance is not a delivery confirmation.
    return unavailable()
  }
}

/**
 * Account-owned phone verification is shared by authenticated Otya products.
 * Legacy Atlas private routes retain their company membership and service proof.
 * Legacy public aliases remain retired; the new explicit account paths are gated.
 */
export async function handleSecurePhoneRoute(request: Request, env: SecurePhoneEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname === '/internal/atlas/guest-receipt-notice') return handleGuestReceiptNotice(request, env)
  const sharedPaths = new Map([
    ['/auth/account/phone/request', '/auth/phone/request'],
    ['/auth/account/phone/verify', '/auth/phone/verify'],
  ])
  const sharedPath = sharedPaths.get(url.pathname)
  if (sharedPath) return handleSecurePhoneRequest(request, env, sharedPath, true)

  const publicPaths = new Set(['/auth/phone/request', '/auth/phone/verify'])
  if (publicPaths.has(url.pathname)) {
    return json({ error: 'Use your Otya account phone verification screen.', code: 'OPOINT_PHONE_VERIFICATION_ONLY' }, 404)
  }

  const privatePaths = new Map([
    ['/internal/opoint/phone/request', '/auth/phone/request'],
    ['/internal/opoint/phone/verify', '/auth/phone/verify'],
  ])
  const targetPath = privatePaths.get(url.pathname)
  if (!targetPath) return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const expectedSecret = await resolveEgoSmsSecret(env.OPOINT_PHONE_SERVICE_TOKEN)
  const suppliedSecret = request.headers.get('x-otya-service-token') ?? ''
  if (request.headers.get('x-otya-service') !== 'opoint'
    || expectedSecret.length < 32
    || !constantTimeEqual(suppliedSecret, expectedSecret)) {
    return json({ error: 'Service not allowed' }, 403)
  }

  // Keep the original body stream. The fixed route mapping is trusted, but
  // the request body is not: avoid buffering it before bounded parsing.
  return handleSecurePhoneRequest(request, env, targetPath)
}


