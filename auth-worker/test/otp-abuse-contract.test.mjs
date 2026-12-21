import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/secure-otp.ts', import.meta.url), 'utf8')

test('password-reset sends are bounded by both email and source IP', () => {
  assert.match(source, /MAX_SENDS_PER_IP/)
  assert.match(source, /secure_otp_send:reset:\$\{email\}/)
  assert.match(source, /secure_otp_send_ip:reset:\$\{ip\}/)
  assert.match(source, /Promise\.all\(\[/)
  assert.match(source, /if \(!emailAllowed \|\| !ipAllowed\)/)
})

test('password-reset verification is bounded across distributed IPs', () => {
  assert.match(source, /MAX_ATTEMPTS_PER_EMAIL/)
  assert.match(source, /secure_otp_attempt:reset:\$\{email\}:\$\{ip\}/)
  assert.match(source, /secure_otp_attempt_global:reset:\$\{email\}/)
  assert.match(source, /if \(!ipAllowed \|\| !emailAllowed\)/)
  assert.match(source, /clearRateLimitBuckets\(env, \[/)
  assert.match(source, /secure_otp_attempt_global:reset:\$\{email\}/)
})

test('uncertain password-reset delivery preserves the short-lived reset code', () => {
  const start = source.indexOf("await issueAccountEmailOtp(env, 'password-reset'")
  const end = source.indexOf("if (path === '/auth/reset-password')", start)
  const sendBlock = source.slice(start, end)

  assert.ok(sendBlock.includes("issueAccountEmailOtp(env, 'password-reset', user.id, email, code)"))
  assert.ok(sendBlock.includes('Password-reset email failed'))
  assert.ok(!sendBlock.includes('AUTH_KV.delete(resetKey)'))
})

test('uncertain password-reset delivery still keeps the account response generic', () => {
  const forgotStart = source.indexOf("if (path === '/auth/forgot-password')")
  const resetStart = source.indexOf("if (path === '/auth/reset-password')")
  const forgotBlock = source.slice(forgotStart, resetStart)

  assert.ok(forgotBlock.includes('catch (error)'))
  assert.ok(forgotBlock.includes('message: GENERIC_RESET_MESSAGE'))
  assert.ok(!forgotBlock.includes('AUTH_KV.delete(resetKey)'))
  assert.doesNotMatch(forgotBlock, /Password-reset email is temporarily unavailable/)
})

test('uncertain verification delivery preserves its short-lived email code', () => {
  const start = source.indexOf("await issueAccountEmailOtp(env, 'verify-email'")
  const end = source.indexOf("return json({ ok: true, message: 'Verification code sent.' })", start)
  const sendBlock = source.slice(start, end)

  assert.ok(sendBlock.includes("issueAccountEmailOtp(env, 'verify-email', user.id, user.email, code)"))
  assert.ok(sendBlock.includes('Verification email failed'))
  assert.ok(!sendBlock.includes('AUTH_KV.delete(verificationKey)'))
  assert.ok(sendBlock.includes('could not confirm whether the verification message was delivered'))
})


test('OTP endpoints add a per-IP Cloudflare edge burst limit while preserving atomic D1 windows', () => {
  assert.match(source, /AUTH_EDGE_RATE_LIMITER/)
  assert.match(source, /secure-otp-edge:\$\{path\}:\$\{clientIp\(request\)\}/)
  assert.match(source, /if \(!\(await edgeBurstAllowed\(request, env, path\)\)\) return rateLimited\(\)/)
  assert.match(source, /Retry-After/)
  assert.match(source, /Cache-Control/)
  assert.match(source, /secure_otp_send_ip:reset:/)
  assert.match(source, /MAX_SENDS_PER_IP = 12/)
})

test('Cloudflare OTP edge rate limit has a bounded namespace and period', () => {
  const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
  assert.match(config, /name = "AUTH_EDGE_RATE_LIMITER"/)
  assert.match(config, /namespace_id = "2001"/)
  assert.match(config, /limit = 15/)
  assert.match(config, /period = 60/)
})

test('edge burst limits have an atomic HMAC-keyed D1 quota fallback and bounded cleanup', () => {
  const helper = source.slice(source.indexOf('async function edgeBurstAllowed'), source.indexOf('function toHex'))
  assert.match(helper, /catch \(error\)/)
  assert.match(helper, /return true/)
  assert.match(helper, /secondary burst-control layer/)
  assert.match(source, /MAX_SENDS_PER_IP = 12/)
  assert.match(source, /MAX_ATTEMPTS_PER_EMAIL = 16/)
  assert.match(source, /async function rateLimitBucketKey/)
  assert.match(source, /otya-otp-rate-limit:/)
  assert.match(source, /INSERT INTO auth_otp_rate_limits/)
  assert.match(source, /ON CONFLICT\(bucket_key\) DO UPDATE/)
  assert.match(source, /RETURNING request_count/)
  assert.match(source, /DELETE FROM auth_otp_rate_limits WHERE bucket_key = \?/)
  assert.match(source, /export async function cleanupOtpRateLimits/)
})

test('OID schedules expiry cleanup for privacy-minimal OTP quota buckets', () => {
  const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
  const entry = readFileSync(new URL('../src/production-entrypoint.ts', import.meta.url), 'utf8')
  assert.match(config, /crons = \["0 \* \* \* \*"\]/)
  assert.match(entry, /async scheduled\(/)
  assert.match(entry, /cleanupOtpRateLimits/)
})

test('registration and explicit account OTP sends require an atomic challenge reservation', () => {
  const registration = readFileSync(new URL('../src/production-email.ts', import.meta.url), 'utf8')
  const account = readFileSync(new URL('../src/account-email-otp.ts', import.meta.url), 'utf8')
  assert.match(account, /WHERE account_email_otp_challenges\.expires_at <= excluded\.expires_at - \?/)
  assert.match(account, /return issued\.meta\.changes === 1/)
  assert.match(registration, /if \(!\(await issueAccountEmailOtp\(env, 'verify-email'/)
  assert.match(source, /if \(!\(await issueAccountEmailOtp\(env, 'password-reset'/)
  assert.match(source, /if \(!\(await issueAccountEmailOtp\(env, 'verify-email'/)
})
