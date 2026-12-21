import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchServiceHeaders, safeUpstreamErrorKind } from '../src/lib/upstream-request.mjs'

const request = () => new Request('https://example.invalid/path')

test('upstream timeout is bounded even when a binding ignores cancellation, without retry', async () => {
  let calls = 0
  let signal
  const binding = { fetch(req) { calls++; signal = req.signal; return new Promise(() => {}) } }
  await assert.rejects(fetchServiceHeaders(binding, request(), 10), { name: 'TimeoutError' })
  assert.equal(calls, 1)
  assert.equal(signal.aborted, true)
})

test('client cancellation propagates to the service request', async () => {
  const controller = new AbortController()
  let forwarded
  const binding = { fetch(req) { forwarded = req; return new Promise(() => {}) } }
  const pending = fetchServiceHeaders(binding, new Request(request(), { signal: controller.signal }), 1000)
  await Promise.resolve()
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(forwarded.signal.aborted, true)
})

test('a pre-cancelled request never invokes the binding', async () => {
  const controller = new AbortController()
  controller.abort()
  let calls = 0
  await assert.rejects(fetchServiceHeaders({ fetch() { calls++ } }, new Request(request(), { signal: controller.signal }), 1000), { name: 'AbortError' })
  assert.equal(calls, 0)
})

test('response headers clear timeout so large or slow streams can finish', async () => {
  let forwarded, streamController
  const stream = new ReadableStream({ start(controller) { streamController = controller } })
  const binding = { async fetch(req) { forwarded = req; return new Response(stream, { headers: { 'content-type': 'application/octet-stream' } }) } }
  const response = await fetchServiceHeaders(binding, request(), 10)
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.equal(forwarded.signal.aborted, false)
  streamController.enqueue(new TextEncoder().encode('fixture'))
  streamController.close()
  assert.equal(await response.text(), 'fixture')
})

test('late upstream response after timeout is cancelled', async () => {
  let release, cancelled = false
  const binding = { fetch() { return new Promise(resolve => { release = resolve }) } }
  await assert.rejects(fetchServiceHeaders(binding, request(), 5), { name: 'TimeoutError' })
  release(new Response(new ReadableStream({ cancel() { cancelled = true } })))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(cancelled, true)
})

test('request method, body, bearer header and response status are preserved', async () => {
  const req = new Request('https://example.invalid/path', { method: 'POST', headers: { authorization: 'Bearer synthetic' }, body: 'fixture' })
  const response = await fetchServiceHeaders({ async fetch(forwarded) {
    assert.equal(forwarded.method, 'POST')
    assert.equal(forwarded.headers.get('authorization'), 'Bearer synthetic')
    assert.equal(await forwarded.text(), 'fixture')
    return new Response('accepted', { status: 202 })
  } }, req, 1000)
  assert.equal(response.status, 202)
  assert.equal(await response.text(), 'accepted')
})

test('error taxonomy never discloses messages or attacker-controlled error names', () => {
  assert.equal(safeUpstreamErrorKind(new Error('Bearer synthetic-secret')), 'UpstreamError')
  assert.equal(safeUpstreamErrorKind({ name: 'https://example.invalid/?token=synthetic' }), 'UpstreamError')
  assert.equal(safeUpstreamErrorKind(null), 'UpstreamError')
  assert.equal(safeUpstreamErrorKind(new DOMException('secret', 'TimeoutError')), 'TimeoutError')
  assert.equal(safeUpstreamErrorKind(new DOMException('secret', 'AbortError')), 'AbortError')
})
