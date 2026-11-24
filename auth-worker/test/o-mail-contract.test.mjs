import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('OID support mail route is service-token protected and uses the central Resend transport', () => {
  const entry = read('src/production-entrypoint.ts')
  const resend = read('src/resend.ts')
  assert.ok(entry.includes('/internal/notifications/o/support-reply'))
  assert.ok(entry.includes("request.headers.get('x-otya-service-token')"))
  assert.ok(entry.includes('matchesInternalServiceSecret'))
  assert.ok(entry.includes('env.OTYA_O_MAIL_SERVICE_TOKEN'))
  assert.ok(entry.includes('sendResendEmail(env.RESEND_API_KEY'))
  assert.ok(entry.includes("'In-Reply-To': messageId"))
  assert.ok(entry.includes('References: messageId'))
  assert.ok(resend.includes('headers?: Record<string, string>'))
  assert.ok(resend.includes('tags?: Array<{ name: string; value: string }>'))
  assert.ok(resend.includes('email.headers'))
  assert.ok(resend.includes('email.tags'))
  assert.ok(resend.includes('skipTemplate?: boolean'))
  assert.ok(resend.includes('email.skipTemplate ? null : (email.template ?? selectTemplate(email))'))
  assert.ok(entry.includes('skipTemplate: true'))
})

test('OID support reply validates recipient, Message-ID, size and stable idempotency', () => {
  const entry = read('src/production-entrypoint.ts')
  for (const expected of [
    'Invalid support reply recipient',
    'Invalid original message ID',
    'Invalid idempotency key',
    '16 * 1024',
    '8 * 1024',
    'matchesInternalServiceSecret',
  ]) assert.ok(entry.includes(expected), `missing contract: ${expected}`)
})

test('OID support reply is an exact internal route, not a general public send endpoint', () => {
  const entry = read('src/production-entrypoint.ts')
  assert.ok(entry.includes("url.pathname !== '/internal/notifications/o/support-reply'"))
  assert.ok(entry.includes("request.headers.get('x-otya-service') !== 'o'"))
  assert.equal(/RESEND_API_KEY\\s*=\\s*['\"]/i.test(entry), false, 'provider keys must never be hard-coded')
  assert.ok(entry.includes("request.headers.get('x-otya-service') !== 'o'"), 'mail actions must remain service-restricted')
})
