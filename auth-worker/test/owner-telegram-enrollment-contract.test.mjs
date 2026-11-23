import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const auth = read('src/admin-mfa.ts')
const phone = read('src/phone-verification.ts')
const telegram = read('../../src/telegram-entrypoint.mjs')

test('owner-device verification completes with one-time email OTP only', () => {
  assert.match(auth, /admin_mfa_otp:/)
  assert.match(auth, /next: 'complete'/)
  assert.match(auth, /admin_mfa_complete:/)
  assert.match(auth, /Complete email verification first/)
  assert.doesNotMatch(auth, /admin_mfa_telegram|telegram_challenge|TELEGRAM_CHALLENGE|markAdminTelegramComplete|confirmAdminTelegramChallenge|telegram-challenge/)
})

test('Telegram webhook keeps notification delivery but has no owner enrollment path', () => {
  assert.match(telegram, /api\/telegram\/webhook/)
  assert.match(telegram, /handleTelegramWebhook\(request, env, ctx\)/)
  assert.doesNotMatch(telegram, /ownerChallengeFromUpdate|owner_\(\[A-Za-z0-9_-\]|admin\/telegram-challenge\/confirm|handleOwnerEnrollmentWebhook/)
})

test('legacy Telegram Gateway phone OTP routes fail closed', () => {
  assert.match(phone, /PHONE_VERIFICATION_UNAVAILABLE/)
  assert.match(phone, /410/)
  assert.doesNotMatch(phone, /TELEGRAM_GATEWAY_TOKEN|gatewayapi\.telegram\.org|sendVerificationMessage|checkVerificationStatus/)
})
