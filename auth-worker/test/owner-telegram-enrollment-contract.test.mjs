import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const auth = read('src/admin-mfa.ts')
const phone = read('src/phone-verification.ts')
const telegram = readFileSync(new URL('../../src/telegram-entrypoint.mjs', import.meta.url), 'utf8')

test('owner step-up uses email OTP followed by authenticator TOTP or a single-use recovery code', () => {
  assert.match(auth, /verifySecondFactor/)
  assert.match(auth, /auth\/admin\/verify-totp/)
  assert.match(auth, /admin_mfa_totp_pending/)
  assert.match(auth, /recovery_code/)
  assert.doesNotMatch(auth, /telegram|Telegram|admin_mfa_telegram/)
})

test('Telegram Gateway phone verification is disabled and fails closed', () => {
  assert.match(phone, /TELEGRAM_OTP_DISABLED/)
  assert.match(phone, /status/)
  assert.doesNotMatch(phone, /gatewayapi\.telegram\.org|TELEGRAM_GATEWAY_TOKEN|sendVerificationMessage|checkVerificationStatus/)
})

test('Telegram webhook is retained for announcements but carries no owner challenge handler', () => {
  assert.match(telegram, /handleTelegramWebhook/)
  assert.match(telegram, /purpose: 'announcements_release_posts_and_event_notifications'/)
  assert.doesNotMatch(telegram, /ownerChallengeFromUpdate|handleOwnerEnrollmentWebhook|telegram-challenge\/confirm/)
})
