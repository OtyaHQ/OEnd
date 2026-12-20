import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const source = readFileSync(new URL('../src/resend.ts', import.meta.url), 'utf8')
const { sendResendEmail } = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64'))
const message = { from: 'Otya <noreply@example.test>', to: ['fixture@example.test'], subject: 'Your Otya verification code', text: 'Use A1234. Expires in 10 minutes.', idempotencyKey: 'fixture-notification' }

test('429 retries the same exact submission and idempotency key', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, body: init.body, key: init.headers['Idempotency-Key'] })
    return requests.length === 1 ? new Response(null, { status: 429, headers: { 'Retry-After': '0' } }) : Response.json({ id: 'fixture-id' })
  })
  assert.equal(await sendResendEmail('fixture-key', message), 'fixture-id')
  assert.equal(requests.length, 2)
  assert.deepEqual(requests[0], requests[1])
})

test('explicit template rejection falls back to branded HTML once', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    requests.push({ body: JSON.parse(init.body), key: init.headers['Idempotency-Key'] })
    return requests.length === 1 ? new Response(null, { status: 422 }) : Response.json({ id: 'fallback-id' })
  })
  assert.equal(await sendResendEmail('fixture-key', message), 'fallback-id')
  assert.ok(requests[0].body.template)
  assert.ok(requests[1].body.html)
  assert.equal(requests[1].key, 'fixture-notification:fallback')
})

test('ambiguous attempt followed by rejection never sends a separate fallback', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    requests.push(init.headers['Idempotency-Key'])
    return new Response(null, { status: requests.length === 1 ? 503 : 422, headers: { 'Retry-After': '0' } })
  })
  await assert.rejects(sendResendEmail('fixture-key', message), /HTTP 503/)
  assert.deepEqual(requests, ['fixture-notification', 'fixture-notification'])
})

test('unauthorized mail is never retried', async t => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response(null, { status: 401 }) })
  await assert.rejects(sendResendEmail('fixture-key', message), /HTTP 401/)
  assert.equal(calls, 1)
})
