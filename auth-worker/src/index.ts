/**
 * otya-auth — Cloudflare Worker
 *
 * Handles all user authentication for the Otya ecosystem.
 * Called by the main otya-backend worker via Service Binding (env.AUTH).
 *
 * Routes:
 *   POST /auth/register           — email + password signup
 *   POST /auth/login              — email + password login (brute-force protected)
 *   POST /auth/refresh            — refresh access token
 *   POST /auth/logout             — revoke refresh token
 *   POST /auth/google             — Google ID token login/signup
 *   POST /auth/forgot-password    — send OTP via email
 *   POST /auth/reset-password     — verify OTP, update password
 *   POST /auth/delete-account     — delete user account + notify OTYA Backend
 *   GET  /auth/verify             — validate JWT (called by otya-backend via Service Binding)
 *   POST /auth/send-verification  — send email verification OTP
 *   POST /auth/verify-email       — verify email via OTP (Bearer JWT + body { otp })
 *   GET  /auth/me                 — return user profile (JWT required)
 *   PATCH /auth/me                — update user profile (JWT required)
 *   POST /auth/backup             — write backup to Google Drive App Folder
 *   GET  /auth/backup             — read backup from Google Drive App Folder
 *   DELETE /auth/backup           — delete backup from Google Drive App Folder
 *
 * Bindings (wrangler.toml):
 *   AUTH_DB  — D1 database
 *   AUTH_KV  — KV namespace (refresh tokens, OTPs, login attempts, drive file IDs)
 *   EMAIL    — Email binding (Cloudflare Email Workers)
 *
 * Secrets (wrangler secret put):
 *   AUTH_JWT_SECRET          — HS256 signing secret for JWTs
 *   GOOGLE_CLIENT_ID         — Google OAuth client ID for ID token verification
 *   OTYA_STORE_INTERNAL_URL  — URL of the OTYA Backend internal endpoint
 *   INTERNAL_SECRET          — Shared secret for OTYA Backend internal calls
 */

import {
  generateUuid,
  hashPassword,
  verifyPassword,
  signJwt,
  verifyJwt,
  generateOtp,
  generateRefreshToken,
  type JwtPayload,
} from './crypto'

import {
  assertSchemaReady,
  getUserByEmail,
  getUserByOtyaId,
  getUserById,
  insertUser,
  upsertGoogleUser,
  updatePasswordHash,
  deleteUser,
  type D1Database,
} from './db'

import { sendResendEmail } from './resend'
import { readBoundedJsonObject } from './bounded-json'
import { revokeAllRefreshSessions as revokeAllRefreshTokens } from './refresh-token-store'
import { verifySecondFactor, type TwoFactorEnv } from './two-factor'

import {
  findBackupFile,
  createBackupFile,
  updateBackupFile,
  downloadBackupFile,
  deleteBackupFile,
} from './drive'

// ── Env interface ─────────────────────────────────────────────────────────────

interface Env {
  AUTH_DB:                  D1Database
  AUTH_KV:                  KVNamespace
  EMAIL?:                   { send(msg: EmailMessage): Promise<void> }
  PRODUCTION_EMAIL_OTP?:    boolean
  RESEND_API_KEY?:           string
  OTYA_EMAIL_TRANSPORT?: Parameters<typeof sendResendEmail>[2]
  EGOSMS_ENABLED?:          string | boolean
  OID_SHARED_PHONE_VERIFICATION_ENABLED?: string | boolean
  AUTH_JWT_SECRET:          string
  GOOGLE_CLIENT_ID?:        string
  PREVERIFIED_GOOGLE_PAYLOAD?: GoogleTokenPayload
  CORS_ORIGIN?:             string
  OTYA_STORE_INTERNAL_URL?: string
  INTERNAL_SECRET?:         string
}

interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
  list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<{
    keys: { name: string }[]
    list_complete: boolean
    cursor?: string
  }>
}

interface EmailMessage {
  from:    { email: string; name?: string }
  to:      { email: string }[]
  subject: string
  text:    string
}

// ── Module-level init flag (Bug 9 fix) ────────────────────────────────────────
// assertSchemaReady runs CREATE TABLE IF NOT EXISTS — idempotent but adds latency.
// We only run it once per Worker instance (cold start), not on every request.
let dbInitialised = false

// ── Token TTLs ────────────────────────────────────────────────────────────────

const ACCESS_TOKEN_TTL_SECS   = 15 * 60           // 15 minutes
const REFRESH_TOKEN_TTL_SECS  = 30 * 24 * 60 * 60 // 30 days
const OTP_TTL_SECS            = 10 * 60            // 10 minutes
const VERIFY_OTP_TTL_SECS     = 10 * 60            // 10 minutes
const LOGIN_ATTEMPT_TTL_SECS  = 15 * 60            // 15 minutes
const MAX_LOGIN_ATTEMPTS      = 5
const MAX_LOGIN_ATTEMPTS_IP   = 20                 // per IP per 15 minutes
const LOGIN_IP_RATE_TTL_SECS  = 15 * 60            // 15 minutes
const LAST_LOGIN_IP_TTL_SECS  = 90 * 24 * 60 * 60 // 90 days
const GOOGLE_VERIFY_TIMEOUT_MS = 8000

// ── CORS helpers ──────────────────────────────────────────────────────────────

/**
 * Allowed origins for CORS.
 * Mobile apps (OTYA Player, SmartPOS, GR App) send no Origin header when
 * making native HTTP requests — those are allowed by returning the primary
 * origin so the browser-side fetch polyfill (if any) still works.
 */
const ALLOWED_ORIGINS = new Set([
  'https://otya.site',
  'https://www.otya.site',
  // Retain old-host CORS during the redirect and cookie transition.
  'https://otya.site',
  'https://www.otya.site',
  'https://docs.petersmartlink.com',
  'https://status.petersmartlink.com',
  'https://space.petersmartlink.com',
])

const PRIMARY_ORIGIN = 'https://otya.site'

/**
 * Return CORS headers for the given request.
 *
 * - If the request Origin is in the allowlist → reflect it back.
 * - If Origin is absent (native mobile HTTP) → return the primary origin.
 * - If Origin is present but NOT in the allowlist → still return the primary
 *   origin (the browser will block the response; we don't expose a wildcard).
 */
function corsHeaders(env: Env, req?: Request): Record<string, string> {
  const requestOrigin = req?.headers.get('Origin') ?? null
  const allowedOrigin =
    requestOrigin && ALLOWED_ORIGINS.has(requestOrigin)
      ? requestOrigin
      : (env.CORS_ORIGIN ?? PRIMARY_ORIGIN)

  return {
    'Access-Control-Allow-Origin':  allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Otya-Drive-Token',
    'Vary': 'Origin',
  }
}

// ── Response helpers ──────────────────────────────────────────────────────────

function jsonOk(data: unknown, env: Env, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...corsHeaders(env, req),
    },
  })
}

function jsonErr(message: string, env: Env, status = 400, req?: Request): Response {
  return jsonOk({ error: message }, env, status, req)
}

// ── JWT helpers ───────────────────────────────────────────────────────────────

async function issueAccessToken(userId: string, email: string | null, secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  return signJwt({ sub: userId, email, iat: now, exp: now + ACCESS_TOKEN_TTL_SECS }, secret)
}

// ── Refresh token helpers (Bug 10 fix: dual-key pattern) ─────────────────────
//
// We store TWO KV entries per refresh token:
//   rt:{token}             -> user_id   (for fast token validation)
//   rt_user:{uid}:{token}  -> "1"       (for fast per-user revocation)
//
// This makes revokeAllRefreshTokens O(user_tokens) instead of O(all_tokens).

async function issueRefreshToken(kv: KVNamespace, userId: string): Promise<string> {
  const token = generateRefreshToken()
  await kv.put(`rt:${token}`, userId, { expirationTtl: REFRESH_TOKEN_TTL_SECS })
  await kv.put(`rt_user:${userId}:${token}`, '1', { expirationTtl: REFRESH_TOKEN_TTL_SECS })
  return token
}

async function revokeRefreshToken(kv: KVNamespace, token: string): Promise<void> {
  const userId = await kv.get(`rt:${token}`)
  await kv.delete(`rt:${token}`)
  if (userId) {
    await kv.delete(`rt_user:${userId}:${token}`)
  }
}

// ── Registration / OTP rate limiting helpers (Task 2) ────────────────────────

const REG_RATE_TTL_SECS       = 60 * 60  // 1 hour
const OTP_RATE_TTL_SECS       = 60 * 60  // 1 hour
const VERIFY_RATE_TTL_SECS    = 60 * 60  // 1 hour
const VERIFY_ATTEMPT_TTL_SECS = 10 * 60  // 10 minutes
const RESET_ATTEMPT_TTL_SECS  = 10 * 60  // 10 minutes
const MAX_REG_PER_IP          = 5
const MAX_OTP_PER_EMAIL       = 3
const MAX_VERIFY_SENDS        = 3
const MAX_VERIFY_ATTEMPTS     = 8
const MAX_RESET_ATTEMPTS      = 8

interface RateLimitResult {
  allowed: boolean
  count:   number
}

async function checkRateLimit(
  kv:  KVNamespace,
  key: string,
  max: number,
  ttl: number,
): Promise<RateLimitResult> {
  const raw   = await kv.get(key)
  const count = raw ? parseInt(raw, 10) : 0
  if (count >= max) return { allowed: false, count }
  const next = count + 1
  await kv.put(key, String(next), { expirationTtl: ttl })
  return { allowed: true, count: next }
}

// ── Brute force protection helpers (Task 3) ───────────────────────────────────

async function getLoginAttempts(kv: KVNamespace, email: string): Promise<number> {
  const val = await kv.get(`login_attempts:${email}`)
  return val ? parseInt(val, 10) : 0
}

async function incrementLoginAttempts(kv: KVNamespace, email: string): Promise<number> {
  const current = await getLoginAttempts(kv, email)
  const next = current + 1
  await kv.put(`login_attempts:${email}`, String(next), { expirationTtl: LOGIN_ATTEMPT_TTL_SECS })
  return next
}

async function resetLoginAttempts(kv: KVNamespace, email: string): Promise<void> {
  await kv.delete(`login_attempts:${email}`)
}

// ── New device login alert helper (Task 4) ────────────────────────────────────

function getClientIp(req: Request): string {
  return (
    req.headers.get('CF-Connecting-IP') ??
    req.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'unknown'
  )
}

async function checkAndAlertNewDeviceLogin(
  kv: KVNamespace,
  env: Env,
  userId: string,
  email: string,
  req: Request,
): Promise<void> {
  const currentIp = getClientIp(req)
  const kvKey     = `last_login_ip:${userId}`

  try {
    const storedIp = await kv.get(kvKey)

    // Update stored IP (fire-and-forget — don't block login)
    kv.put(kvKey, currentIp, { expirationTtl: LAST_LOGIN_IP_TTL_SECS }).catch(() => {})

    // Send alert only if IP changed and we had a stored IP
    if (storedIp && storedIp !== currentIp && env.EMAIL) {
      const now = new Date().toUTCString()
      env.EMAIL.send({
        from:    { email: 'noreply@otya.site', name: 'Otya' },
        to:      [{ email }],
        subject: 'New sign-in to your Otya account',
        text: [
          'Hi there,',
          '',
          'We detected a new sign-in to your Otya account from a different location.',
          '',
          `IP address : ${currentIp}`,
          `Time       : ${now}`,
          '',
          'If this was you, no action is needed.',
          '',
          'If you did NOT log in, please change your password immediately at:',
          'https://otya.site',
          '',
          '— Otya',
        ].join('\n'),
      }).catch(e => console.error('[auth] New device alert email failed:', (e as Error)?.message))
    }
  } catch (e) {
    // Non-fatal — don't block login on KV errors
    console.error('[auth] checkAndAlertNewDeviceLogin failed:', (e as Error)?.message)
  }
}

// ── Google ID token verification ──────────────────────────────────────────────

interface GoogleTokenPayload {
  sub:            string
  email:          string
  email_verified: boolean | string
  name?:          string
  picture?:       string
  aud:            string
  iss:            string
  exp:            number | string
  iat?:           number | string
}

function validatedGooglePayload(
  payload: GoogleTokenPayload | undefined,
  clientId: string,
): GoogleTokenPayload | null {
  if (!payload) return null
  const verifiedEmail = payload.email_verified === true || payload.email_verified === 'true'
  const expiry = Number(payload.exp ?? 0)
  const issuerOk = payload.iss === 'accounts.google.com' || payload.iss === 'https://accounts.google.com'
  const now = Math.floor(Date.now() / 1000)
  if (
    payload.aud !== clientId
    || !issuerOk
    || !verifiedEmail
    || !payload.sub
    || !payload.email
    || !Number.isFinite(expiry)
    || expiry <= now
  ) return null
  return payload
}

/**
 * Verify a Google ID token using Google's tokeninfo endpoint. Production passes
 * a payload already verified by the outer Auth boundary so this fallback is
 * used only by compatibility/tests and remains explicitly timeout-bounded.
 */
async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  preverified?: GoogleTokenPayload,
): Promise<GoogleTokenPayload | null> {
  const trusted = validatedGooglePayload(preverified, clientId)
  if (trusted) return trusted

  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(GOOGLE_VERIFY_TIMEOUT_MS),
      },
    )
    if (!res.ok) return null
    return validatedGooglePayload(await res.json() as GoogleTokenPayload, clientId)
  } catch {
    return null
  }
}

// ── JWT extraction helper ─────────────────────────────────────────────────────

async function requireJwt(req: Request, env: Env): Promise<JwtPayload | null> {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return null
  const token = authHeader.slice(7)
  return verifyJwt(token, env.AUTH_JWT_SECRET)
}

// ── Email verification helper ─────────────────────────────────────────────────

async function sendVerificationOtp(env: Env, userId: string, email: string): Promise<void> {
  // The production wrapper issues the atomic D1 challenge and sends the only email.
  if (env.PRODUCTION_EMAIL_OTP) return
  const otp = generateOtp()
  await env.AUTH_KV.put(`verify_otp:${userId}`, otp, { expirationTtl: VERIFY_OTP_TTL_SECS })

  if (env.EMAIL) {
    await env.EMAIL.send({
      from:    { email: 'noreply@otya.site', name: 'Otya' },
      to:      [{ email }],
      subject: 'Your Otya verification code',
      text: [
        'Please verify your email address to complete your Otya account setup.',
        '',
        'Your verification code is:',
        '',
        `    ${otp}`,
        '',
        'This code expires in 10 minutes.',
        '',
        'If you did not create an account, please ignore this email.',
        '— The OTYA Team',
      ].join('\n'),
    })
  }
}

// ── Route handlers ────────────────────────────────────────────────────────────

/** POST /auth/register */
async function handleRegister(req: Request, env: Env): Promise<Response> {
  // ── IP-based registration rate limit (Bug 6 fix) ──────────────────────────────────────
  const ip = getClientIp(req)
  const regRate = await checkRateLimit(env.AUTH_KV, `reg_rate:${ip}`, MAX_REG_PER_IP, REG_RATE_TTL_SECS)
  if (!regRate.allowed) {
    return jsonErr('Too many registrations from this IP. Try again in 1 hour.', env, 429)
  }

  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { email, password, name } = body as { email?: string; password?: string; name?: string }

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return jsonErr('Valid email is required', env)
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    return jsonErr('Password must be at least 8 characters', env)
  }

  const normalizedEmail = email.toLowerCase().trim()

  const existing = await getUserByEmail(env.AUTH_DB, normalizedEmail)
  if (existing) return jsonErr('Email already registered', env, 409)

  const userId       = generateUuid()
  const passwordHash = await hashPassword(password)

  await insertUser(env.AUTH_DB, {
    id:            userId,
    email:         normalizedEmail,
    password_hash: passwordHash,
    google_id:     null,
    name:          typeof name === 'string' ? name.trim() : null,
    avatar_url:    null,
  })

  const accessToken  = await issueAccessToken(userId, normalizedEmail, env.AUTH_JWT_SECRET)
  const refreshToken = await issueRefreshToken(env.AUTH_KV, userId)

  // Production registration sends only its verification message, even when a legacy email adapter is present.
  if (env.EMAIL && !env.PRODUCTION_EMAIL_OTP) {
    try {
      await env.EMAIL.send({
        from:    { email: 'noreply@otya.site', name: 'Otya' },
        to:      [{ email: normalizedEmail }],
        subject: 'Welcome to Otya!',
        text: [
          `Hi ${name ?? 'there'}!`,
          '',
          'Welcome to Otya. Your account has been created successfully.',
          '',
          'Welcome to your Otya Account.',
          '— The OTYA Team',
        ].join('\n'),
      })
    } catch (e) {
      console.error('[auth/register] Failed to send welcome email:', (e as Error)?.message)
    }
  }

  // Send verification OTP (non-fatal)
  try {
    await sendVerificationOtp(env, userId, normalizedEmail)
  } catch (e) {
    console.error('[auth/register] Failed to send verification OTP:', (e as Error)?.message)
  }

  return jsonOk({
    ok:            true,
    access_token:  accessToken,
    refresh_token: refreshToken,
    user: {
      id:          userId,
      email:       normalizedEmail,
      name:        typeof name === 'string' ? name.trim() : null,
      is_verified: 0,
    },
  }, env, 201)
}

/** POST /auth/login — email or public Otya ID + password */
async function handleLogin(req: Request, env: Env): Promise<Response> {
  // Shared IP limit protects both email and public-ID login aliases.
  const ip = getClientIp(req)
  const ipRate = await checkRateLimit(
    env.AUTH_KV, `login_ip_rate:${ip}`, MAX_LOGIN_ATTEMPTS_IP, LOGIN_IP_RATE_TTL_SECS,
  )
  if (!ipRate.allowed) {
    return jsonErr('Too many login attempts from this IP. Try again in 15 minutes.', env, 429)
  }

  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  // "identifier" is the current cross-product contract. "email" remains
  // accepted for existing Omy clients; "otya_id" is an explicit alias for
  // callers that prefer a named field.
  const rawIdentifier = body.identifier ?? body.otya_id ?? body.email
  const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : ''
  const password = body.password

  if (!identifier || typeof password !== 'string' || password.length === 0 || password.length > 1024) {
    return jsonErr('identifier and password are required', env)
  }
  if (identifier.length > 254) {
    return jsonErr('Invalid email or Otya ID', env)
  }

  const isEmail = identifier.includes('@')
  const isNewOtyaId = /^3id[0-9]{5}$/i.test(identifier)
  const isLegacyOtyaId = /^2IS[0-9]{8}$/i.test(identifier)
  const isOtyaId = isNewOtyaId || isLegacyOtyaId
  const normalizedIdentifier = isEmail
    ? identifier.toLowerCase()
    : isNewOtyaId
      ? identifier.toLowerCase()
      : identifier.toUpperCase()

  // Resolve either public login alias to one private account. This makes the
  // per-account brute-force counter common to email and Otya ID sign-in.
  const user = isEmail
    ? await getUserByEmail(env.AUTH_DB, normalizedIdentifier)
    : isOtyaId
      ? await getUserByOtyaId(env.AUTH_DB, normalizedIdentifier)
      : null
  const loginKey = user?.id ?? await sha256Hex(normalizedIdentifier)

  const attempts = await getLoginAttempts(env.AUTH_KV, loginKey)
  if (attempts >= MAX_LOGIN_ATTEMPTS) {
    return jsonErr('Too many failed attempts. Try again in 15 minutes.', env, 429)
  }

  if (!user || !user.password_hash) {
    await incrementLoginAttempts(env.AUTH_KV, loginKey)
    return jsonErr('Invalid email or password', env, 401)
  }

  const valid = await verifyPassword(password, user.password_hash)
  if (!valid) {
    await incrementLoginAttempts(env.AUTH_KV, loginKey)
    return jsonErr('Invalid email or password', env, 401)
  }

  await resetLoginAttempts(env.AUTH_KV, loginKey)

  const accessToken = await issueAccessToken(user.id, user.email, env.AUTH_JWT_SECRET)
  const refreshToken = await issueRefreshToken(env.AUTH_KV, user.id)

  if (user.email) {
    checkAndAlertNewDeviceLogin(env.AUTH_KV, env, user.id, user.email, req).catch(() => {})
  }

  return jsonOk({
    ok: true,
    access_token: accessToken,
    refresh_token: refreshToken,
    user: {
      id: user.id,
      otya_id: user.otya_id,
      email: user.email,
      name: user.name,
      avatar_url: user.avatar_url,
      is_verified: user.is_verified,
    },
  }, env)
}

/** POST /auth/refresh */
const EMAIL_LOGIN_OTP_TTL_SECS = 10 * 60
const EMAIL_LOGIN_OTP_SEND_TTL_SECS = 60 * 60
const EMAIL_LOGIN_OTP_RESEND_COOLDOWN_SECS = 60
const EMAIL_LOGIN_OTP_ATTEMPT_TTL_SECS = 15 * 60
const EMAIL_LOGIN_OTP_MAX_SENDS = 3
const EMAIL_LOGIN_OTP_MAX_SENDS_PER_IP = 12
const EMAIL_LOGIN_OTP_MAX_ATTEMPTS = 5
const EMAIL_LOGIN_OTP_MAX_VERIFY_PER_EMAIL = 10
const EMAIL_LOGIN_OTP_MAX_VERIFY_PER_IP = 20
const EMAIL_LOGIN_OTP_CODE_RE = /^[A-Z][0-9]{4}$/
const EMAIL_LOGIN_OTP_GENERIC_MESSAGE = 'If an Otya Account matches that address, a sign-in code will be sent. Check your Inbox, Spam or Junk, and Promotions. The code expires after 10 minutes; only the newest code works. If it does not arrive, wait at least one minute before requesting another.'
const EMAIL_LOGIN_OTP_INVALID_MESSAGE = 'Invalid or expired sign-in code.'

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function emailLoginOtpDigest(
  env: Env,
  userId: string,
  challengeId: string,
  email: string,
  code: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.AUTH_JWT_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const payload = 'otya-email-login:' + userId + ':' + challengeId + ':' + email + ':' + code.trim().toUpperCase()
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

type EmailLoginChallengeRow = {
  user_id: string
  challenge_id: string
  email_normalized: string
  code_digest: string
  attempt_count: number
  expires_at: string
  status: string
  email: string
  name: string | null
  avatar_url: string | null
}

/** POST /auth/login/otp/request — request an inbox-bound Otya sign-in code. */
async function handleRequestEmailLoginOtp(req: Request, env: Env): Promise<Response> {
  const body = await readBoundedJsonObject(req, 2048)
  if (!body) return jsonErr('Invalid request', env, 400, req)

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    return jsonOk({ ok: true, message: EMAIL_LOGIN_OTP_GENERIC_MESSAGE }, env, 202, req)
  }

  // Hash identifiers before placing them in KV keys. KV contains only rate
  // counters and never the user's email address, IP address or one-time code.
  const [emailKey, ipKey] = await Promise.all([
    sha256Hex(email),
    sha256Hex(getClientIp(req)),
  ])
  const [emailAllowed, ipAllowed] = await Promise.all([
    checkRateLimit(
      env.AUTH_KV,
      'email_login_otp_send_email:' + emailKey,
      EMAIL_LOGIN_OTP_MAX_SENDS,
      EMAIL_LOGIN_OTP_SEND_TTL_SECS,
    ),
    checkRateLimit(
      env.AUTH_KV,
      'email_login_otp_send_ip:' + ipKey,
      EMAIL_LOGIN_OTP_MAX_SENDS_PER_IP,
      EMAIL_LOGIN_OTP_SEND_TTL_SECS,
    ),
  ])
  if (!emailAllowed.allowed || !ipAllowed.allowed) {
    return jsonOk({ ok: true, message: EMAIL_LOGIN_OTP_GENERIC_MESSAGE }, env, 202, req)
  }

  const user = await getUserByEmail(env.AUTH_DB, email)
  // Production deliberately disables the legacy EMAIL binding. Use the same
  // server-side Resend transport as password reset and verification instead.
  if (!user?.email || (!env.RESEND_API_KEY && !env.OTYA_EMAIL_TRANSPORT && !env.EMAIL)) {
    return jsonOk({ ok: true, message: EMAIL_LOGIN_OTP_GENERIC_MESSAGE }, env, 202, req)
  }

  const challengeId = generateUuid()
  const code = generateOtp()
  const expiresAt = new Date(Date.now() + EMAIL_LOGIN_OTP_TTL_SECS * 1000).toISOString()
  const codeDigest = await emailLoginOtpDigest(env, user.id, challengeId, email, code)

  // One row per account makes a reissued code supersede the previous one.
  // Verification consumes it with a single conditional D1 UPDATE, so concurrent
  // requests cannot redeem the same challenge twice.
  // Only the request that wins the database cooldown may send an email.
  // Concurrent tabs or retries cannot replace a just-issued code, even when
  // the distributed KV rate counters have not observed each other's writes.
  const issued = await env.AUTH_DB.prepare(
    "INSERT INTO email_login_challenges (user_id,challenge_id,email_normalized,code_digest,attempt_count,expires_at,status,created_at,consumed_at) VALUES (?,?,?,?,0,?,'PENDING',datetime('now'),NULL) ON CONFLICT(user_id) DO UPDATE SET challenge_id=excluded.challenge_id,email_normalized=excluded.email_normalized,code_digest=excluded.code_digest,attempt_count=0,expires_at=excluded.expires_at,status='PENDING',created_at=datetime('now'),consumed_at=NULL WHERE datetime(email_login_challenges.created_at) <= datetime('now',?)",
  ).bind(user.id, challengeId, email, codeDigest, expiresAt, `-${EMAIL_LOGIN_OTP_RESEND_COOLDOWN_SECS} seconds`).run()
  if (issued.meta.changes !== 1) {
    return jsonOk({ ok: true, message: EMAIL_LOGIN_OTP_GENERIC_MESSAGE }, env, 202, req)
  }

  try {
    const message = {
      from: 'Otya <noreply@otya.site>',
      to: [user.email],
      subject: 'Your Otya sign-in code',
      text: [
        'Use this one-time code to sign in to your Otya Account:',
        '',
        code,
        '',
        'This code expires in 10 minutes and can be used once.',
        'If you did not request this code, you can ignore this email.',
        '— Otya',
      ].join('\n'),
    }
    if (env.RESEND_API_KEY || env.OTYA_EMAIL_TRANSPORT) {
      await sendResendEmail(env.RESEND_API_KEY, {
        ...message,
        idempotencyKey: `otya:sign-in-otp:${challengeId}`,
        tags: [
          { name: 'category', value: 'account-security' },
          { name: 'purpose', value: 'sign-in-otp' },
        ],
      }, env.OTYA_EMAIL_TRANSPORT)
    } else if (env.EMAIL) {
      // Retained for local/test environments that still provide the legacy binding.
      await env.EMAIL.send({
        from: { email: 'noreply@otya.site', name: 'Otya' },
        to: [{ email: user.email }],
        subject: message.subject,
        text: message.text,
      })
    }
  } catch (error) {
    // Keep the ten-minute challenge pending: an uncertain transport outcome may still have delivered it.
    console.error('[auth/email-otp] Sign-in code delivery failed:', error instanceof Error ? error.name : 'UnknownError')
  }

  return jsonOk({ ok: true, message: EMAIL_LOGIN_OTP_GENERIC_MESSAGE }, env, 202, req)
}

/** POST /auth/login/otp/verify — consume a one-use email code and issue a normal Otya session. */
async function handleVerifyEmailLoginOtp(req: Request, env: Env): Promise<Response> {
  const body = await readBoundedJsonObject(req, 2048)
  if (!body) return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''
  if (!email || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)
  }

  const [emailKey, ipKey] = await Promise.all([
    sha256Hex(email),
    sha256Hex(getClientIp(req)),
  ])
  const [emailAllowed, ipAllowed] = await Promise.all([
    checkRateLimit(
      env.AUTH_KV,
      'email_login_otp_verify_email:' + emailKey,
      EMAIL_LOGIN_OTP_MAX_VERIFY_PER_EMAIL,
      EMAIL_LOGIN_OTP_ATTEMPT_TTL_SECS,
    ),
    checkRateLimit(
      env.AUTH_KV,
      'email_login_otp_verify_ip:' + ipKey,
      EMAIL_LOGIN_OTP_MAX_VERIFY_PER_IP,
      EMAIL_LOGIN_OTP_ATTEMPT_TTL_SECS,
    ),
  ])
  if (!emailAllowed.allowed || !ipAllowed.allowed) {
    return jsonErr('Too many sign-in attempts. Request a new code later.', env, 429, req)
  }

  const challenge = await env.AUTH_DB.prepare(
    "SELECT c.user_id,c.challenge_id,c.email_normalized,c.code_digest,c.attempt_count,c.expires_at,c.status,u.email,u.name,u.avatar_url FROM email_login_challenges c JOIN users u ON u.id=c.user_id WHERE c.email_normalized=? AND lower(trim(COALESCE(u.email,'')))=c.email_normalized LIMIT 1",
  ).bind(email).first<EmailLoginChallengeRow>()

  if (!challenge || challenge.status !== 'PENDING') {
    return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)
  }

  const expiresAt = Date.parse(challenge.expires_at)
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    await env.AUTH_DB.prepare(
      "UPDATE email_login_challenges SET status='EXPIRED' WHERE user_id=? AND challenge_id=? AND status='PENDING'",
    ).bind(challenge.user_id, challenge.challenge_id).run()
    return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)
  }

  if (challenge.attempt_count >= EMAIL_LOGIN_OTP_MAX_ATTEMPTS) {
    return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)
  }

  const codeIsWellFormed = EMAIL_LOGIN_OTP_CODE_RE.test(code)
  const suppliedDigest = codeIsWellFormed
    ? await emailLoginOtpDigest(env, challenge.user_id, challenge.challenge_id, email, code)
    : ''

  if (!codeIsWellFormed || suppliedDigest !== challenge.code_digest) {
    await env.AUTH_DB.prepare(
      "UPDATE email_login_challenges SET attempt_count=attempt_count+1,status=CASE WHEN attempt_count+1 >= ? THEN 'LOCKED' ELSE status END WHERE user_id=? AND challenge_id=? AND status='PENDING' AND attempt_count < ? AND datetime(expires_at) > datetime('now') AND code_digest <> ?",
    ).bind(
      EMAIL_LOGIN_OTP_MAX_ATTEMPTS,
      challenge.user_id,
      challenge.challenge_id,
      EMAIL_LOGIN_OTP_MAX_ATTEMPTS,
      suppliedDigest,
    ).run()
    return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)
  }

  // Only a correct, unexpired email code may reveal the account's MFA requirement.
  // Keep the challenge pending until both factors are accepted; the conditional
  // consume below still makes a successful challenge single-use under concurrency.
  const totp = typeof body.totp_code === 'string' ? body.totp_code.trim() || undefined : undefined
  const recovery = typeof body.recovery_code === 'string' ? body.recovery_code.trim() || undefined : undefined
  let factorReserved = false
  if (codeIsWellFormed && suppliedDigest === challenge.code_digest) {
    // Claim one attempt before checking an actual second-factor submission.
    // D1, rather than eventually consistent KV, is the authority for the
    // combined email-code/second-factor attempt budget. Missing a factor is
    // a normal first step and must not use an attempt.
    if (totp || recovery) {
      const claimed = await env.AUTH_DB.prepare(
        "UPDATE email_login_challenges SET attempt_count=attempt_count+1 WHERE user_id=? AND challenge_id=? AND email_normalized=? AND code_digest=? AND status='PENDING' AND attempt_count < ? AND datetime(expires_at) > datetime('now')",
      ).bind(challenge.user_id, challenge.challenge_id, email, suppliedDigest, EMAIL_LOGIN_OTP_MAX_ATTEMPTS).run()
      if (claimed.meta.changes !== 1) return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)
      factorReserved = true
    }
    const result = await verifySecondFactor(env as unknown as TwoFactorEnv, challenge.user_id, totp, recovery)
    if (result !== 'not-enabled' && result !== 'valid') {
      if (factorReserved) {
        await env.AUTH_DB.prepare(
          "UPDATE email_login_challenges SET status='LOCKED' WHERE user_id=? AND challenge_id=? AND status='PENDING' AND attempt_count >= ?",
        ).bind(challenge.user_id, challenge.challenge_id, EMAIL_LOGIN_OTP_MAX_ATTEMPTS).run()
      }
      const code = result === 'required' ? 'TWO_FACTOR_REQUIRED' : result === 'invalid' ? 'TWO_FACTOR_INVALID' : 'TWO_FACTOR_UNAVAILABLE'
      const error = result === 'required' ? 'Enter your authenticator or recovery code.' : result === 'invalid' ? 'The authenticator or recovery code is invalid.' : 'Two-step verification is temporarily unavailable.'
      return jsonOk({ error, code }, env, result === 'unavailable' ? 503 : 401, req)
    }
  }

  const consumed = await env.AUTH_DB.prepare(
    "UPDATE email_login_challenges SET status='CONSUMED',consumed_at=CURRENT_TIMESTAMP WHERE user_id=? AND challenge_id=? AND email_normalized=? AND code_digest=? AND status='PENDING' AND attempt_count < ? AND datetime(expires_at) > datetime('now')",
  ).bind(
    challenge.user_id,
    challenge.challenge_id,
    email,
    suppliedDigest,
    // A successfully reserved fifth attempt may consume the challenge.
    EMAIL_LOGIN_OTP_MAX_ATTEMPTS + (factorReserved ? 1 : 0),
  ).run()

  if (consumed.meta.changes !== 1) return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)

  const verified = await env.AUTH_DB.prepare(
    "UPDATE users SET is_verified=1,updated_at=datetime('now') WHERE id=? AND lower(trim(COALESCE(email,'')))=?",
  ).bind(challenge.user_id, email).run()
  if (verified.meta.changes !== 1) {
    return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)
  }

  const user = await getUserById(env.AUTH_DB, challenge.user_id)
  if (!user?.email) return jsonErr(EMAIL_LOGIN_OTP_INVALID_MESSAGE, env, 401, req)

  const accessToken = await issueAccessToken(user.id, user.email, env.AUTH_JWT_SECRET)
  const refreshToken = await issueRefreshToken(env.AUTH_KV, user.id)
  return jsonOk({
    ok: true,
    access_token: accessToken,
    refresh_token: refreshToken,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar_url: user.avatar_url,
      is_verified: user.is_verified,
    },
  }, env, 200, req)
}

/** POST /auth/refresh */

async function handleRefresh(req: Request, env: Env): Promise<Response> {
  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { refresh_token } = body as { refresh_token?: string }
  if (!refresh_token) return jsonErr('refresh_token is required', env)

  const userId = await env.AUTH_KV.get(`rt:${refresh_token}`)
  if (!userId) return jsonErr('Invalid or expired refresh token', env, 401)

  const user = await getUserById(env.AUTH_DB, userId)
  if (!user) {
    await revokeRefreshToken(env.AUTH_KV, refresh_token)
    return jsonErr('User not found', env, 401)
  }

  const accessToken = await issueAccessToken(user.id, user.email, env.AUTH_JWT_SECRET)

  return jsonOk({
    ok:           true,
    access_token: accessToken,
    user: {
      id:          user.id,
      email:       user.email,
      name:        user.name,
      avatar_url:  user.avatar_url,
      is_verified: user.is_verified,
    },
  }, env)
}

/** POST /auth/logout */
async function handleLogout(req: Request, env: Env): Promise<Response> {
  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { refresh_token } = body as { refresh_token?: string }
  if (!refresh_token) return jsonErr('refresh_token is required', env)

  await revokeRefreshToken(env.AUTH_KV, refresh_token)
  return jsonOk({ ok: true }, env)
}

/** POST /auth/google */
async function handleGoogle(req: Request, env: Env): Promise<Response> {
  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { id_token } = body as { id_token?: string }
  if (!id_token) return jsonErr('id_token is required', env)

  if (!env.GOOGLE_CLIENT_ID) {
    return jsonErr('Google auth not configured', env, 503)
  }

  const googlePayload = await verifyGoogleIdToken(
    id_token,
    env.GOOGLE_CLIENT_ID,
    env.PREVERIFIED_GOOGLE_PAYLOAD,
  )
  if (!googlePayload) return jsonErr('Invalid Google ID token', env, 401)

  const { sub: googleId, email, name, picture } = googlePayload
  const normalizedEmail = email.toLowerCase().trim()

  const user = await upsertGoogleUser(env.AUTH_DB, {
    id:         generateUuid(),
    email:      normalizedEmail,
    google_id:  googleId,
    name:       name ?? null,
    avatar_url: picture ?? null,
  })

  if (!user) return jsonErr('Failed to create or update user', env, 500)

  const accessToken  = await issueAccessToken(user.id, user.email, env.AUTH_JWT_SECRET)
  const refreshToken = await issueRefreshToken(env.AUTH_KV, user.id)

  // New device login alert (Task 4) — fire-and-forget
  if (user.email) checkAndAlertNewDeviceLogin(env.AUTH_KV, env, user.id, user.email, req).catch(() => {})

  return jsonOk({
    ok:            true,
    access_token:  accessToken,
    refresh_token: refreshToken,
    user: {
      id:          user.id,
      email:       user.email,
      name:        user.name,
      avatar_url:  user.avatar_url,
      is_verified: user.is_verified,
    },
  }, env)
}

/** POST /auth/forgot-password */
async function handleForgotPassword(req: Request, env: Env): Promise<Response> {
  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { email } = body as { email?: string }
  if (!email) return jsonErr('email is required', env)

  const normalizedEmail = (email as string).toLowerCase().trim()

  // ── Per-email OTP rate limit ───────────────────────────────────────────────
  // Apply before the user lookup to prevent timing-based enumeration.
  const otpRate = await checkRateLimit(
    env.AUTH_KV, `otp_rate:${normalizedEmail}`, MAX_OTP_PER_EMAIL, OTP_RATE_TTL_SECS,
  )
  if (!otpRate.allowed) {
    // Return generic success to prevent email enumeration
    return jsonOk({ ok: true, message: 'If that email exists, an OTP has been sent.' }, env)
  }

  // Always return success to prevent email enumeration
  const user = await getUserByEmail(env.AUTH_DB, normalizedEmail)
  if (!user) {
    return jsonOk({ ok: true, message: 'If that email exists, an OTP has been sent.' }, env)
  }

  const otp = generateOtp()
  await env.AUTH_KV.put(`otp:${normalizedEmail}`, otp, { expirationTtl: OTP_TTL_SECS })

  if (env.EMAIL) {
    try {
      await env.EMAIL.send({
        from:    { email: 'noreply@otya.site', name: 'Otya' },
        to:      [{ email: normalizedEmail }],
        subject: 'Your Otya password reset code',
        text: [
          'You requested a password reset for your Otya account.',
          '',
          'Your reset code is:',
          '',
          `    ${otp}`,
          '',
          '(1 letter + 3 digits — enter it exactly as shown)',
          '',
          'This code expires in 10 minutes.',
          '',
          'If you did not request this, please ignore this email.',
          '— The OTYA Team',
        ].join('\n'),
      })
    } catch (e) {
      console.error('[auth/forgot-password] Failed to send OTP email:', (e as Error)?.message)
    }
  }

  return jsonOk({ ok: true, message: 'If that email exists, an OTP has been sent.' }, env)
}

/** POST /auth/reset-password */
async function handleResetPassword(req: Request, env: Env): Promise<Response> {
  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { email, otp, new_password } = body as {
    email?: string
    otp?: string
    new_password?: string
  }

  if (!email || !otp || !new_password) {
    return jsonErr('email, otp, and new_password are required', env)
  }
  if ((new_password as string).length < 8) {
    return jsonErr('Password must be at least 8 characters', env)
  }

  const normalizedEmail = (email as string).toLowerCase().trim()
  const resetRate = await checkRateLimit(
    env.AUTH_KV,
    `reset_attempt:${normalizedEmail}:${getClientIp(req)}`,
    MAX_RESET_ATTEMPTS,
    RESET_ATTEMPT_TTL_SECS,
  )
  if (!resetRate.allowed) {
    return jsonErr('Too many reset attempts. Request a new code and try again later.', env, 429)
  }

  const storedOtp = await env.AUTH_KV.get(`otp:${normalizedEmail}`)

  if (!storedOtp || storedOtp.toUpperCase() !== otp.trim().toUpperCase()) {
    return jsonErr('Invalid or expired OTP', env, 401)
  }

  const user = await getUserByEmail(env.AUTH_DB, normalizedEmail)
  if (!user) return jsonErr('User not found', env, 404)

  const newHash = await hashPassword(new_password as string)
  await updatePasswordHash(env.AUTH_DB, user.id, newHash)
  await env.AUTH_KV.delete(`otp:${normalizedEmail}`)
  await env.AUTH_KV.delete(`reset_attempt:${normalizedEmail}:${getClientIp(req)}`)
  await revokeAllRefreshTokens(env.AUTH_KV, user.id)

  return jsonOk({ ok: true, message: 'Password updated successfully. Please sign in again.' }, env)
}

/** POST /auth/delete-account */
async function handleDeleteAccount(req: Request, env: Env): Promise<Response> {
  const payload = await requireJwt(req, env)
  if (!payload) return jsonErr('Authorization header required or token invalid', env, 401)

  const user = await getUserById(env.AUTH_DB, payload.sub)
  if (!user) return jsonErr('User not found', env, 404)

  await deleteUser(env.AUTH_DB, payload.sub)
  await revokeAllRefreshTokens(env.AUTH_KV, payload.sub)

  // Clean up Drive file ID from KV
  await env.AUTH_KV.delete(`drive_file:${payload.sub}`)

  // Notify OTYA Backend to delete all user data (Gap 5) — fire-and-forget
  if (env.OTYA_STORE_INTERNAL_URL && env.INTERNAL_SECRET) {
    fetch(`${env.OTYA_STORE_INTERNAL_URL}/api/internal/delete-user`, {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'X-Internal-Secret': env.INTERNAL_SECRET,
      },
      body: JSON.stringify({ user_id: payload.sub }),
      signal: AbortSignal.timeout(GOOGLE_VERIFY_TIMEOUT_MS),
    }).catch(e => console.error('[auth/delete-account] Failed to notify OTYA Backend:', (e as Error)?.message))
  }

  return jsonOk({ ok: true, message: 'Account deleted.' }, env)
}

/** GET /auth/verify — called by product Workers via Service Binding */
async function handleVerify(req: Request, env: Env): Promise<Response> {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonErr('Authorization header required', env, 401)
  }

  const token = authHeader.slice(7)
  const payload = await verifyJwt(token, env.AUTH_JWT_SECRET)

  if (!payload) {
    return jsonOk({ ok: false, error: 'Invalid or expired token' }, env, 401)
  }

  // Product APIs depend on the identity authority, not just a signature.
  // Deleted accounts must be denied and a temporary lookup outage is 503.
  // Downstream clients distinguish that outage from an invalid session.
  let currentEmail: string | null = null
  let emailVerified = false
  try {
    const row = await env.AUTH_DB.prepare(
      'SELECT email, is_verified FROM users WHERE id = ? LIMIT 1',
    ).bind(payload.sub).first<{ email?: string | null; is_verified?: number | boolean }>()
    if (!row) return jsonOk({ ok: false, error: 'Invalid or expired token' }, env, 401)
    currentEmail = typeof row.email === 'string' ? row.email.trim().toLowerCase() : null
    const tokenEmail = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
    emailVerified = (row?.is_verified === 1 || row?.is_verified === true)
      && Boolean(currentEmail)
      && currentEmail === tokenEmail
  } catch {
    console.error('[auth/verify] Identity lookup unavailable')
    return jsonOk({ ok: false, error: 'Identity service temporarily unavailable' }, env, 503)
  }

  return jsonOk({
    ok: true,
    user_id: payload.sub,
    email: currentEmail,
    email_verified: emailVerified,
  }, env)
}

/** POST /auth/send-verification */
async function handleSendVerification(req: Request, env: Env): Promise<Response> {
  const payload = await requireJwt(req, env)
  if (!payload) return jsonErr('Authorization header required or token invalid', env, 401)

  const user = await getUserById(env.AUTH_DB, payload.sub)
  if (!user) return jsonErr('User not found', env, 404)
  if (!user.email) return jsonErr('Add an email address to your OTYA Account before verifying email.', env, 400)

  if (user.is_verified) {
    return jsonOk({ ok: true, message: 'Email already verified.' }, env)
  }

  const sendRate = await checkRateLimit(
    env.AUTH_KV, `verify_send:${payload.sub}`, MAX_VERIFY_SENDS, VERIFY_RATE_TTL_SECS,
  )
  if (!sendRate.allowed) {
    return jsonErr('Too many verification codes requested. Try again later.', env, 429)
  }

  try {
    await sendVerificationOtp(env, user.id, user.email)
  } catch (e) {
    console.error('[auth/send-verification] Failed:', (e as Error)?.message)
    return jsonErr('Failed to send verification OTP', env, 500)
  }

  return jsonOk({ ok: true, message: 'Verification OTP sent.' }, env)
}

/** POST /auth/verify-email — verify email via OTP (Bearer JWT + body { otp }) */
async function handleVerifyEmail(req: Request, env: Env): Promise<Response> {
  const payload = await requireJwt(req, env)
  if (!payload) return jsonErr('Authorization header required or token invalid', env, 401)

  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { otp } = body as { otp?: string }
  if (!otp || typeof otp !== 'string') {
    return jsonErr('otp is required', env, 400)
  }

  const verifyRate = await checkRateLimit(
    env.AUTH_KV, `verify_attempt:${payload.sub}`, MAX_VERIFY_ATTEMPTS, VERIFY_ATTEMPT_TTL_SECS,
  )
  if (!verifyRate.allowed) {
    return jsonErr('Too many verification attempts. Request a new code and try again later.', env, 429)
  }

  const storedOtp = await env.AUTH_KV.get(`verify_otp:${payload.sub}`)
  if (!storedOtp) {
    return jsonErr('No pending verification OTP — request a new one', env, 400)
  }

  // Case-insensitive comparison, trim whitespace
  if (storedOtp.toUpperCase() !== otp.trim().toUpperCase()) {
    return jsonErr('Invalid or expired OTP', env, 401)
  }

  try {
    await env.AUTH_DB.prepare(
      "UPDATE users SET is_verified = 1, updated_at = datetime('now') WHERE id = ?"
    ).bind(payload.sub).run()
  } catch (e) {
    console.error('[auth/verify-email] D1 update failed:', (e as Error)?.message)
    return jsonErr('Failed to verify email', env, 500)
  }

  await env.AUTH_KV.delete(`verify_otp:${payload.sub}`)
  await env.AUTH_KV.delete(`verify_attempt:${payload.sub}`)

  return jsonOk({ ok: true, message: 'Email verified successfully.' }, env)
}

/** GET /auth/me (Task 6) */
async function handleGetMe(req: Request, env: Env): Promise<Response> {
  const payload = await requireJwt(req, env)
  if (!payload) return jsonErr('Authorization header required or token invalid', env, 401)

  const user = await getUserById(env.AUTH_DB, payload.sub)
  if (!user) return jsonErr('User not found', env, 404)

  return jsonOk({
    ok: true,
    user: {
      id:          user.id,
      email:       user.email,
      name:        user.name,
      avatar_url:  user.avatar_url,
      is_verified: user.is_verified,
      // Only the current authenticated user's verification state, never the phone number.
      phone_verified: Boolean(user.phone_number && user.phone_verified_at),
      phone_verification_available: user.is_verified === 1
        && (env.EGOSMS_ENABLED === true || env.EGOSMS_ENABLED === 'true')
        && (env.OID_SHARED_PHONE_VERIFICATION_ENABLED === true || env.OID_SHARED_PHONE_VERIFICATION_ENABLED === 'true'),
      created_at:  user.created_at,
    },
  }, env)
}

/** PATCH /auth/me (Task 6) */
async function handlePatchMe(req: Request, env: Env): Promise<Response> {
  const payload = await requireJwt(req, env)
  if (!payload) return jsonErr('Authorization header required or token invalid', env, 401)

  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { name, avatar_url } = body as { name?: string; avatar_url?: string }

  if (name === undefined && avatar_url === undefined) {
    return jsonErr('At least one of name or avatar_url is required', env, 400)
  }

  // Build update query dynamically based on provided fields
  const setClauses: string[] = ["updated_at = datetime('now')"]
  const binds: unknown[]     = []

  if (name !== undefined) {
    setClauses.push('name = ?')
    binds.push(typeof name === 'string' ? name.trim() : null)
  }
  if (avatar_url !== undefined) {
    setClauses.push('avatar_url = ?')
    binds.push(typeof avatar_url === 'string' ? avatar_url.trim() : null)
  }

  binds.push(payload.sub)

  try {
    await env.AUTH_DB.prepare(
      `UPDATE users SET ${setClauses.join(', ')} WHERE id = ?`
    ).bind(...binds).run()
  } catch (e) {
    console.error('[auth/me PATCH] D1 update failed:', (e as Error)?.message)
    return jsonErr('Failed to update profile', env, 500)
  }

  const user = await getUserById(env.AUTH_DB, payload.sub)
  if (!user) return jsonErr('User not found', env, 404)

  return jsonOk({
    ok: true,
    user: {
      id:          user.id,
      email:       user.email,
      name:        user.name,
      avatar_url:  user.avatar_url,
      is_verified: user.is_verified,
      created_at:  user.created_at,
    },
  }, env)
}

// ── Drive backup handlers (Task 2) ────────────────────────────────────────────

/** POST /auth/backup */
async function handleBackupPost(req: Request, env: Env): Promise<Response> {
  const payload = await requireJwt(req, env)
  if (!payload) return jsonErr('Authorization header required or token invalid', env, 401)

  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { drive_token, data } = body as { drive_token?: string; data?: unknown }
  if (!drive_token || typeof drive_token !== 'string') {
    return jsonErr('drive_token is required', env, 400)
  }
  if (data === undefined) {
    return jsonErr('data is required', env, 400)
  }

  try {
    // Check if we already have a file ID cached in KV
    let fileId = await env.AUTH_KV.get(`drive_file:${payload.sub}`)

    if (!fileId) {
      // Search Drive for existing file
      fileId = await findBackupFile(drive_token)
    }

    if (fileId) {
      // Update existing file
      await updateBackupFile(drive_token, fileId, data)
    } else {
      // Create new file
      fileId = await createBackupFile(drive_token, data)
    }

    // Cache the file ID in KV (90 days TTL)
    await env.AUTH_KV.put(`drive_file:${payload.sub}`, fileId, { expirationTtl: 90 * 24 * 60 * 60 })

    return jsonOk({ ok: true, file_id: fileId }, env)
  } catch (e) {
    console.error('[auth/backup POST] Drive operation failed:', (e as Error)?.message)
    return jsonErr(`Drive backup failed: ${(e as Error)?.message ?? 'unknown error'}`, env, 502)
  }
}

/** GET /auth/backup */
async function handleBackupGet(req: Request, env: Env): Promise<Response> {
  const payload = await requireJwt(req, env)
  if (!payload) return jsonErr('Authorization header required or token invalid', env, 401)

  const url         = new URL(req.url)
  const drive_token = req.headers.get('X-Otya-Drive-Token') ?? url.searchParams.get('drive_token')
  if (!drive_token) return jsonErr('Google Drive permission is required', env, 400)

  try {
    let fileId = await env.AUTH_KV.get(`drive_file:${payload.sub}`)

    if (!fileId) {
      fileId = await findBackupFile(drive_token)
      if (!fileId) {
        return jsonOk({ ok: true, data: null }, env)
      }
      await env.AUTH_KV.put(`drive_file:${payload.sub}`, fileId, { expirationTtl: 90 * 24 * 60 * 60 })
    }

    const data = await downloadBackupFile(drive_token, fileId)
    return jsonOk({ ok: true, data }, env)
  } catch (e) {
    console.error('[auth/backup GET] Drive operation failed:', (e as Error)?.message)
    return jsonErr(`Drive restore failed: ${(e as Error)?.message ?? 'unknown error'}`, env, 502)
  }
}

/** DELETE /auth/backup */
async function handleBackupDelete(req: Request, env: Env): Promise<Response> {
  const payload = await requireJwt(req, env)
  if (!payload) return jsonErr('Authorization header required or token invalid', env, 401)

  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return jsonErr('Invalid JSON body', env) }

  const { drive_token } = body as { drive_token?: string }
  if (!drive_token || typeof drive_token !== 'string') {
    return jsonErr('drive_token is required', env, 400)
  }

  try {
    const fileId = await env.AUTH_KV.get(`drive_file:${payload.sub}`)

    if (fileId) {
      await deleteBackupFile(drive_token, fileId)
      await env.AUTH_KV.delete(`drive_file:${payload.sub}`)
    }

    return jsonOk({ ok: true }, env)
  } catch (e) {
    console.error('[auth/backup DELETE] Drive operation failed:', (e as Error)?.message)
    return jsonErr(`Drive delete failed: ${(e as Error)?.message ?? 'unknown error'}`, env, 502)
  }
}

// ── Main fetch handler ────────────────────────────────────────────────────────

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Ensure schema once per Worker instance (Bug 9 fix — not on every request)
    if (!dbInitialised) {
      try {
        await assertSchemaReady(env.AUTH_DB)
        dbInitialised = true
      } catch (e) {
        console.error('[auth] assertSchemaReady failed:', (e as Error)?.message)
      }
    }

    const url    = new URL(request.url)
    const path   = url.pathname
    const method = request.method.toUpperCase()

    // Handle CORS preflight
    if (method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(env, request),
      })
    }

    try {
      if (method === 'POST' && path === '/auth/register') {
        return handleRegister(request, env)
      }
      if (method === 'POST' && path === '/auth/login') {
        return handleLogin(request, env)
      }
      if (method === 'POST' && path === '/auth/login/otp/request') {
        return handleRequestEmailLoginOtp(request, env)
      }
      if (method === 'POST' && path === '/auth/login/otp/verify') {
        return handleVerifyEmailLoginOtp(request, env)
      }
      if (method === 'POST' && path === '/auth/refresh') {
        return handleRefresh(request, env)
      }
      if (method === 'POST' && path === '/auth/logout') {
        return handleLogout(request, env)
      }
      if (method === 'POST' && path === '/auth/google') {
        return handleGoogle(request, env)
      }
      if (method === 'POST' && path === '/auth/forgot-password') {
        return handleForgotPassword(request, env)
      }
      if (method === 'POST' && path === '/auth/reset-password') {
        return handleResetPassword(request, env)
      }
      if (method === 'POST' && path === '/auth/delete-account') {
        return handleDeleteAccount(request, env)
      }
      if (method === 'GET' && path === '/auth/verify') {
        return handleVerify(request, env)
      }
      if (method === 'POST' && path === '/auth/send-verification') {
        return handleSendVerification(request, env)
      }
      if (method === 'POST' && path === '/auth/verify-email') {
        return handleVerifyEmail(request, env)
      }
      if (method === 'GET' && path === '/auth/me') {
        return handleGetMe(request, env)
      }
      if (method === 'PATCH' && path === '/auth/me') {
        return handlePatchMe(request, env)
      }
      if (method === 'POST' && path === '/auth/backup') {
        return handleBackupPost(request, env)
      }
      if (method === 'GET' && path === '/auth/backup') {
        return handleBackupGet(request, env)
      }
      if (method === 'DELETE' && path === '/auth/backup') {
        return handleBackupDelete(request, env)
      }

      return jsonErr('Not found', env, 404)
    } catch (e) {
      console.error('[auth] Unhandled error:', (e as Error)?.message, (e as Error)?.stack)
      return jsonErr('Internal server error', env, 500)
    }
  },
} satisfies ExportedHandler<Env>


