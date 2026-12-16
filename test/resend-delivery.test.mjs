import test from 'node:test'
import assert from 'node:assert/strict'
import { sendResendEmail } from '../auth-worker/src/resend.ts'

const email = {
  from: 'Otya <noreply@example.com>',
  to: ['test@example.com'],
  subject: 'Otya service notice',
  text: 'First detail.\nSecond detail.',
}

async function mocked(responses, run) {
  const original = globalThis.fetch
  const payloads = []
  const idempotencyKeys = []
  globalThis.fetch = async (_url, init) => {
    payloads.push(JSON.parse(init.body))
    idempotencyKeys.push(init.headers['Idempotency-Key'])
    const next = responses.shift()
    if (next instanceof Error) throw next
    return next
  }
  try {
    await run(payloads, idempotencyKeys)
  } finally {
    globalThis.fetch = original
  }
}

test('service notice uses published alias and preserves all message lines', async () => {
  await mocked([Response.json({ id: 'accepted' })], async calls => {
    assert.equal(await sendResendEmail('test-key', email), 'accepted')
    assert.equal(calls[0].template.id, 'otya-service-notice-1')
    assert.equal(calls[0].template.variables.MESSAGE, email.text)
  })
})

test('transient email failures retry at most three times with one idempotency key', async () => {
  const retryable = [
    [
      new TypeError('network unavailable'),
      new TypeError('network unavailable'),
      new TypeError('network unavailable'),
    ],
    [408, 425, 429, 500, 503].map(status => Response.json({}, {
      status,
      headers: { 'retry-after': '0' },
    })).flatMap(response => [response, response, response]),
  ].flat()

  // A network interruption and representative HTTP retry classes use the same
  // stable request key for every attempt; an ambiguous outcome is never retried
  // with a fresh identity.
  for (const responses of [
    [new TypeError('network unavailable'), new TypeError('network unavailable'), new TypeError('network unavailable')],
    [Response.json({}, { status: 429, headers: { 'retry-after': '0' } }), Response.json({}, { status: 429, headers: { 'retry-after': '0' } }), Response.json({}, { status: 429, headers: { 'retry-after': '0' } })],
    [Response.json({}, { status: 503, headers: { 'retry-after': '0' } }), Response.json({}, { status: 503, headers: { 'retry-after': '0' } }), Response.json({}, { status: 503, headers: { 'retry-after': '0' } })],
  ]) {
    await mocked(responses, async (calls, keys) => {
      await assert.rejects(sendResendEmail('test-key', { ...email, idempotencyKey: 'otya:test:retry' }))
      assert.equal(calls.length, 3)
      assert.deepEqual(keys, ['otya:test:retry', 'otya:test:retry', 'otya:test:retry'])
    })
  }
  assert.equal(retryable.length, 18)
})

test('an ambiguous successful response without an accepted message ID is not retried', async () => {
  await mocked([Response.json({})], async (calls, keys) => {
    await assert.rejects(sendResendEmail('test-key', email))
    assert.equal(calls.length, 1)
    assert.equal(keys.length, 1)
  })
})

test('explicit missing-template rejection uses an escaped branded fallback', async () => {
  await mocked([Response.json({}, { status: 404 }), Response.json({ id: 'fallback' })], async calls => {
    await sendResendEmail('test-key', { ...email, text: '<script>unsafe</script>' })
    assert.equal(calls.length, 2)
    assert.match(calls[1].html, /&lt;script&gt;/)
    assert.equal(calls[1].text, '<script>unsafe</script>')
  })
})

test('fallback OTP email is accessible, branded and highlights the one-time code', async () => {
  await mocked([Response.json({ id: 'accepted' })], async calls => {
    await sendResendEmail('test-key', {
      ...email,
      subject: 'Your Otya verification code',
      text: 'Use this code to verify your Otya Account:\n\nA1234\n\nThis code expires in 10 minutes.',
      skipTemplate: true,
      idempotencyKey: 'otya:test:fallback-otp',
    })
    assert.match(calls[0].html, /<html lang="en">/)
    assert.match(calls[0].html, /Use this code to verify your Otya Account/)
    assert.match(calls[0].html, /A1234/)
    assert.match(calls[0].html, /#EAFBFF/)
    assert.match(calls[0].html, /official Otya service message/)
    assert.match(calls[0].html, /display:none!important/)
    assert.doesNotMatch(calls[0].html, /Resend|GitHub|Firebase|Cloudflare/)
  })
})

test('admin verification preserves its purpose instead of using a generic template', async () => {
  await mocked([Response.json({ id: 'admin' })], async calls => {
    await sendResendEmail('test-key', {
      ...email,
      subject: 'Your Otya owner security verification',
      text: 'Verification code: A1234\nOnly approve your own admin request.',
    })
    assert.equal(calls[0].template, undefined)
    assert.match(calls[0].text, /Only approve/)
  })
})
