import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const terms = read('src/app/terms/page.tsx')
const privacy = read('src/app/privacy/page.tsx')

test('public terms do not describe Telegram as an identity or verification provider', () => {
  assert.match(terms, /Otya sign-in and account verification use email OTP/)
  assert.match(terms, /Google may be linked as an additional sign-in method/)
  assert.match(terms, /Telegram is used only for public announcements/)
  assert.match(terms, /not an identity, sign-in, account-linking, OTP, MFA or recovery channel/)
  assert.doesNotMatch(terms, /email, Google, Telegram, phone or other approved verification methods/)
})

test('public privacy page limits Telegram to announcements and release communications', () => {
  assert.match(privacy, /Email OTP is used for Otya account sign-in and verification/)
  assert.match(privacy, /Google may be linked as an additional sign-in method/)
  assert.match(privacy, /Telegram is used only for public announcements/)
  assert.match(privacy, /not used for account identity, sign-in, account linking, OTP delivery, MFA or recovery/)
  assert.doesNotMatch(privacy, /Optional Google, Telegram, email or phone verification/)
})
