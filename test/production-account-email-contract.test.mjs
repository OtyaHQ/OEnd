import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const wrapper = read('auth-worker/src/production-entrypoint.ts')
const productionEntrypoint = wrapper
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
  assert.match(email, /otya-otp:verify-email:/)
  assert.match(email, /hmac-sha256:/)
  assert.ok(email.includes("'verify_otp:' + userId"))
  assert.match(email, /otya:registration-verification:/)
  assert.match(email, /idempotencyKey:/)
  assert.match(email, /category', value: 'account-security'/)
  assert.ok(email.includes('await env.AUTH_KV.put(key, digest'))
  assert.ok(email.includes('a timeout may follow successful acceptance'))
  assert.ok(!email.includes('AUTH_KV.delete(key)'))
  assert.doesNotMatch(email, /env\.EMAIL\s*(?:\.|\?|\[|\()/)
})

test('new-device alerts use privacy-preserving network fingerprints and stable delivery identity', () => {
  assert.ok(email.includes("'resend_last_login_network:' + userId"))
  assert.match(email, /otya:new-device-network:/)
  assert.match(email, /legacy === currentIp/)
  assert.match(email, /if \(!previous && !legacy\)/)
  assert.match(email, /crypto\.subtle\.sign/)
  assert.match(email, /otya:new-device:/)
  assert.match(email, /timeZone: 'Africa\/Kampala'/)
  assert.match(email, /account\/security/)
  assert.match(email, /subject: 'New login to your Otya account'/)
  assert.match(email, /Otya <noreply@otya\.site>/)
  assert.doesNotMatch(email, /IP address\s*:/)
  assert.doesNotMatch(email, /console\.error\([^\n]*\.message/)
  assert.ok(productionEntrypoint.includes("Google new-device alert failed:', error instanceof Error ? error.name : 'UnknownError'"))
  assert.ok(productionEntrypoint.includes("Registration verification delivery failed:', error instanceof Error ? error.name : 'UnknownError'"))
  assert.ok(productionEntrypoint.includes("Sign-in new-device alert failed:', error instanceof Error ? error.name : 'UnknownError'"))
  assert.ok(productionEntrypoint.includes("timeZone: 'Africa/Kampala'"))
  assert.ok(productionEntrypoint.includes("'This invitation expires on ' + expiryLabel + '.'"))
  assert.ok(!productionEntrypoint.includes("new Date(expiration).toISOString()"))
})
