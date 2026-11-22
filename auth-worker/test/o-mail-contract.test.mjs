import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('OID support mail route is service-token protected and uses the central Resend transport', () => {
  const entry = read('src/production-entrypoint.ts')
  const resend = read('src/resend.ts')
  assert.match(entry, /internal\\/notifications\\/o\\/support-reply/)
  assert.match(entry, /x-otya-service-token/)
  assert.match(entry, /matchesInternalServiceSecret/)
  assert.match(entry, /env\\.OTYA_O_MAIL_SERVICE_TOKEN/)
  assert.match(entry, /sendResendEmail\\(env\\.RESEND_API_KEY/)
  assert.match(entry, /emailId, to/)
  assert.match(resend, /headers\\?: Record<string, string>/)
  assert.match(resend, /tags\\?: Array/)
  assert.match(resend, /email\\.headers/)
  assert.match(resend, /email\\.tags/)
})

test('OID support reply validates recipient, Message-ID, size and stable idempotency', () => {
  const entry = read('src/production-entrypoint.ts')
  assert.match(entry, /Invalid support reply recipient/)
  assert.match(entry, /Invalid original message ID/)
  assert.match(entry, /Invalid idempotency key/)
  assert.match(entry, /16 \\* 1024/)
  assert.match(entry, /8 \\* 1024/)
  assert.match(entry, /In-Reply-To/)
  assert.match(entry, /References: messageId/)
})

test('OID support reply is an exact internal route, not a general public send endpoint', () => {
  const entry = read('src/production-entrypoint.ts')
  assert.match(entry, /url\\.pathname !== '\/internal\/notifications\/o\/support-reply'/)
  assert.match(entry, /request\\.headers\\.get\\('x-otya-service'\\) !== 'o'/)
  assert.doesNotMatch(entry, /RESEND_API_KEY\\s*=|whsec_[A-Za-z0-9+/=_-]{10,}/)
})
