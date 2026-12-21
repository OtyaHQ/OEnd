import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const wrapper = read('auth-worker/src/production-entrypoint.ts')
const email = read('auth-worker/src/production-email.ts')
const wrangler = read('auth-worker/wrangler.toml')

test('production auth keeps legacy Cloudflare email disabled', () => {
  assert.doesNotMatch(wrangler, /\[\[send_email\]\]|binding\s*=\s*"EMAIL"/i)
  assert.match(wrapper, /EMAIL: undefined/)
  assert.match(wrapper, /deliverRegistrationEmails/)
  assert.match(wrapper, /deliverNewDeviceAlert/)
})

test('registration verification uses Resend and an HMAC-only active OTP', () => {
  assert.match(email, /sendResendEmail/)
  const challenges = read('auth-worker/src/account-email-otp.ts')
  assert.match(email, /issueAccountEmailOtp\(env, 'verify-email', userId, email, code\)/)
  assert.match(challenges, /HMAC/)
  assert.match(challenges, /otya-account-email-otp-v1/)
  assert.match(challenges, /INSERT INTO account_email_otp_challenges/)
  assert.match(wrapper, /PRODUCTION_EMAIL_OTP: true/)
  const legacy = read('auth-worker/src/index.ts')
  assert.match(legacy, /if \(env\.EMAIL && !env\.PRODUCTION_EMAIL_OTP\)/)
  assert.match(legacy, /if \(env\.PRODUCTION_EMAIL_OTP\) return/)
  assert.match(email, /skipTemplate: true/)
  assert.doesNotMatch(email, /AUTH_KV\.put\(.*(?:code|digest)/)
  assert.doesNotMatch(email, /AUTH_KV\.delete\(key\)/)
  assert.doesNotMatch(email, /env\.EMAIL\s*(?:\.|\?|\[|\()/)
})

test('new-device alerts use isolated Resend state during legacy cleanup', () => {
  assert.match(email, /'resend_last_login_network:' \+ userId/)
  assert.match(email, /'resend_last_login_ip:' \+ userId/)
  assert.match(email, /AUTH_KV\.delete\(legacyKey\)/)
  assert.doesNotMatch(email, /AUTH_KV\.put\(key, (ip|currentIp),/)
  assert.match(email, /subject: 'New login to your Otya account'/)
  assert.match(email, /Otya <noreply@otya\.site>/)
})
