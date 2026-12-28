import { generateOtp, verifyJwt } from './crypto'
import { readBoundedJsonObject } from './bounded-json'
import { getUserById, type D1Database, type D1Statement } from './db'
import { EgoSmsConfigurationError, EgoSmsRejectedError, resolveEgoSmsSecret, sendEgoSms, UGANDA_E164_PHONE_RE, type EgoSmsEnv } from './egosms'

interface RateLimitBinding { limit(input: { key: string; delta?: number }): Promise<{ success: boolean }> }
interface BatchDb extends D1Database {
  batch(statements: D1Statement[]): Promise<Array<{ meta?: { changes?: number } }>>
}
export interface SecurePhoneEnv extends EgoSmsEnv {
  AUTH_DB: D1Database
  AUTH_JWT_SECRET: string
  AUTH_EDGE_RATE_LIMITER?: RateLimitBinding
  OPOINT_PHONE_SERVICE_TOKEN?: string | { get(): Promise<string> }
  AUTH_KV?: { get(key: string): Promise<string | null> }
  OTYA_CLIENT_PHONE_VERIFICATION_ENABLED?: string
  OTYA_CLIENT_PHONE_HOURLY_LIMIT?: string
  OTYA_CLIENT_PHONE_DAILY_LIMIT?: string
}

const OTP_TTL_SECONDS = 10 * 60
const RESEND_COOLDOWN_SECONDS = 60
const MAX_SENDS_PER_USER = 3
const MAX_SENDS_PER_PHONE = 3
const MAX_SENDS_PER_IP = 12
const MAX_ATTEMPTS = 5
const CODE_RE = /^[A-Z][0-9]{4}$/

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } })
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
  if (!header?.startsWith('Bearer ') || header.length > 8192) return null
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
  const suppliedToken = url.searchParams.get('token') ?? ''
  if (!expectedToken || !/^[a-f0-9]{64}$/.test(expectedToken)
    || !constantTimeEqual(suppliedToken, expectedToken)) {
    return json({ error: 'Webhook authentication failed' }, 401)
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return json({ error: 'Webhook payload too large' }, 413)
  }
  const rawBody = await request.text()
  if (new TextEncoder().encode(rawBody).byteLength > 4096) {
    return json({ error: 'Webhook payload too large' }, 413)
  }

  let body: Record<string, unknown>
  try {
    const parsed = JSON.parse(rawBody)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ error: 'Invalid webhook payload' }, 400)
    }
    body = parsed as Record<string, unknown>
  } catch {
    return json({ error: 'Invalid webhook JSON' }, 400)
  }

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

  if (!/^[A-Za-z0-9._-]{8,256}$/.test(trackingCode)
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
    await env.AUTH_DB.prepare(`
      INSERT INTO egosms_delivery_receipts
        (tracking_code, recipient_digest, provider_status, provider_delivery_at, received_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(tracking_code) DO UPDATE SET
        provider_status=CASE
          WHEN egosms_delivery_receipts.provider_status='DELIVERED' THEN 'DELIVERED'
          ELSE excluded.provider_status
        END,
        provider_delivery_at=CASE
          WHEN egosms_delivery_receipts.provider_status='DELIVERED'
            THEN COALESCE(egosms_delivery_receipts.provider_delivery_at, CASE WHEN excluded.provider_status='DELIVERED' THEN excluded.provider_delivery_at END)
          ELSE COALESCE(excluded.provider_delivery_at, egosms_delivery_receipts.provider_delivery_at)
        END,
        received_at=datetime('now')
      WHERE egosms_delivery_receipts.recipient_digest=excluded.recipient_digest
    `).bind(trackingCode, recipientDigest, normalizedStatus, deliveryDate).run()

    await env.AUTH_DB.prepare(`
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
    `).bind(trackingCode, recipientDigest, trackingCode, recipientDigest, trackingCode, number, recipientDigest).run()

    // Acknowledge quickly; no customer-facing action is performed in the webhook.
    return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[auth/egosms-webhook] receipt persistence failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Webhook persistence unavailable' }, 503)
  }
}

// Fixed upper bounds protect the SMS wallet even if thousands of verified
// accounts or distributed IPs attempt to enqueue sends. Missing or zero
// operator configuration fails closed; the staff-only path is unchanged.
function clientPhoneLimits(env: SecurePhoneEnv): { hourly: number; daily: number } | null {
  const hour = env.OTYA_CLIENT_PHONE_HOURLY_LIMIT ?? ''
  const day = env.OTYA_CLIENT_PHONE_DAILY_LIMIT ?? ''
  if (!/^[1-9][0-9]{0,2}$/.test(hour) || !/^[1-9][0-9]{0,2}$/.test(day)) return null
  const hourly = Number(hour), daily = Number(day)
  return hourly <= 60 && daily <= 500 && hourly <= daily ? { hourly, daily } : null
}

async function handleSecurePhoneRequest(request: Request, env: SecurePhoneEnv, path: string, customer = false): Promise<Response | null> {
  if (path !== '/auth/phone/request' && path !== '/auth/phone/verify') return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!(await burstAllowed(request, env, path))) return json({ error: 'Too many requests. Try again shortly.' }, 429)

  const user = await userForRequest(request, env)
  if (!user) return json({ error: 'Sign in to Otya first.' }, 401)
  if (customer && (user.is_verified !== 1 || !user.email)) return json({ error: 'Verify your Otya email first.', code: 'EMAIL_VERIFICATION_REQUIRED' }, 403)
  if (!(env.EGOSMS_ENABLED === true || env.EGOSMS_ENABLED === 'true')) {
    return json({ error: 'Phone verification is temporarily unavailable. Try again later.' }, 503)
  }

  const limits = customer ? clientPhoneLimits(env) : null
  if (customer && !limits) return json({ error: 'Phone verification is temporarily unavailable.', code: 'PHONE_VERIFICATION_UNAVAILABLE' }, 503)
  if (customer && !await bump(env, 'client-phone-action:' + user.id, 12, 60)) return json({ error: 'Too many requests.' }, 429)
  if (customer && !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return json({ error: 'Invalid JSON body' }, 400)
  const body = await readBoundedJsonObject(request, customer ? 1024 : 4096)
  if (!body) return json({ error: 'Invalid JSON body' }, 400)
  if (customer) {
    const field = path === '/auth/phone/request' ? 'phone_number' : 'otp'
    if (Object.keys(body).length !== 2 || typeof body[field] !== 'string' ||
        typeof body.refresh_token !== 'string' || !/^[a-f0-9]{64}$/.test(body.refresh_token)) {
      return json({ error: 'Invalid verification request' }, 400)
    }
    if (!env.AUTH_KV || await env.AUTH_KV.get('rt:' + body.refresh_token) !== user.id) {
      return json({ error: 'Sign in again to verify your phone.', code: 'LIVE_SESSION_REQUIRED' }, 403)
    }
  }

  if (path === '/auth/phone/request') {
    const phone = typeof body.phone_number === 'string' ? body.phone_number.trim() : ''
    if (!UGANDA_E164_PHONE_RE.test(phone)) return json({ error: 'Enter a valid Uganda phone number in +256 format.' }, 400)
    if (user.phone_verified_at && user.phone_number === phone) return json({ ok: true, status: 'already_verified' })
    if (user.phone_verified_at) return json({ error: 'Changing a verified phone number requires account recovery.', code: 'PHONE_CHANGE_REQUIRES_RECOVERY' }, 409)

    // The public customer flow never looks up account occupancy before proof
    // of possession, so a phone number is not an account-discovery oracle.
    // The private, membership-gated staff path retains its established check.
    if (!customer) {
      const existing = await env.AUTH_DB.prepare('SELECT id FROM users WHERE phone_number=? AND id<>? LIMIT 1')
        .bind(phone, user.id).first<{ id: string }>()
      if (existing) return json({ error: 'This phone number cannot be used for this account.' }, 409)
    }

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
    if (customer && limits) {
      // Quota consumption precedes every provider attempt, including unknown outcomes.
      if (!await bump(env, 'client-phone-send-global-hour', limits.hourly, 3600)
        || !await bump(env, 'client-phone-send-global-day', limits.daily, 86400)) {
        return json({ error: 'Phone verification quota reached. Try again later.' }, 429)
      }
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

  // A wrong OTP must not be mistaken by the customer app for an expired
  // bearer (401); retain the established private staff response.
  const invalidCode = () => json({ error: 'Invalid or expired verification code.', ...(customer ? { code: 'INVALID_PHONE_CODE' } : {}) }, customer ? 400 : 401)
  const code = typeof body.otp === 'string' ? body.otp.trim().toUpperCase() : ''
  if (!CODE_RE.test(code)) return invalidCode()
  const challenge = await env.AUTH_DB.prepare(`
    SELECT challenge_id,phone_number,code_digest,attempt_count,status,expires_at
    FROM phone_verification_challenges WHERE user_id=? LIMIT 1
  `).bind(user.id).first<{
    challenge_id: string; phone_number: string; code_digest: string;
    attempt_count: number; status: string; expires_at: string;
  }>()
  if (!challenge || challenge.status !== 'PENDING' || Date.parse(challenge.expires_at) <= Date.now()
      || challenge.attempt_count >= MAX_ATTEMPTS) return invalidCode()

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
    return invalidCode()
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
          AND (?=0 OR (is_verified=1 AND email IS NOT NULL AND length(email)>0))
          AND EXISTS (SELECT 1 FROM phone_verification_challenges c
            WHERE c.user_id=users.id AND c.challenge_id=? AND c.phone_number=?
              AND c.code_digest=? AND c.status='PENDING' AND c.attempt_count<?
              AND datetime(c.expires_at)>datetime('now'))
      `).bind(challenge.phone_number, verifiedAt, user.id, customer ? 1 : 0, challenge.challenge_id,
        challenge.phone_number, expected, MAX_ATTEMPTS),
      env.AUTH_DB.prepare(`
        UPDATE phone_verification_challenges SET status='CONSUMED',consumed_at=?
        WHERE user_id=? AND challenge_id=? AND phone_number=? AND code_digest=?
          AND status='PENDING' AND attempt_count<? AND datetime(expires_at)>datetime('now')
          AND EXISTS (SELECT 1 FROM users u WHERE u.id=? AND u.phone_number=?
            AND u.phone_verified_at=? AND u.phone_verification_method='egosms')
      `).bind(verifiedAt, user.id, challenge.challenge_id, challenge.phone_number,
        expected, MAX_ATTEMPTS, user.id, challenge.phone_number, verifiedAt),
    ])
    if (Number(results[1]?.meta?.changes ?? 0) !== 1) {
      return json({ error: 'Phone verification could not be completed. Request a new code.' }, 409)
    }
    return json({ ok: true, status: 'verified' })
  } catch (error) {
    // The existing unique phone index prevents two accounts claiming one number.
    console.error('[auth/phone] Atomic phone verification failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Phone verification could not be completed safely.', ...(customer ? { code: 'PHONE_LINK_REQUIRES_RECOVERY' } : {}) }, 409)
  }
}

/**
 * Legacy shared OID paths remain retired. Atlas calls private service-binding
 * paths after membership authorization. Customer enrollment is separately
 * gated and uses the same OTP engine, quotas and identity record.
 */
export async function handleSecurePhoneRoute(request: Request, env: SecurePhoneEnv): Promise<Response | null> {
  const url = new URL(request.url)
  const publicPaths = new Set(['/auth/phone/request', '/auth/phone/verify'])
  if (publicPaths.has(url.pathname)) {
    return json({ error: 'Use your authorized Otya or Atlas account to verify your phone.', code: 'OPOINT_PHONE_VERIFICATION_ONLY' }, 404)
  }

  const clientPaths = new Map([
    ['/auth/client/phone/request', '/auth/phone/request'],
    ['/auth/client/phone/verify', '/auth/phone/verify'],
  ])
  const clientPath = clientPaths.get(url.pathname)
  if (clientPath) {
    if (env.OTYA_CLIENT_PHONE_VERIFICATION_ENABLED !== 'true' || url.search) return json({ error: 'Not available' }, 404)
    try {
      return await handleSecurePhoneRequest(request, env, clientPath, true)
    } catch {
      return json({ error: 'Phone verification is temporarily unavailable.', code: 'PHONE_VERIFICATION_UNAVAILABLE' }, 503)
    }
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

