import test from 'node:test'
import assert from 'node:assert/strict'
import { readBoundedJsonObject } from '../src/bounded-json.ts'
import { readFileSync } from 'node:fs'

function request(body, headers = {}) {
  return new Request('https://example.test/auth/login/otp/request', { method: 'POST', body, headers, duplex: 'half' })
}

test('a normal login payload is accepted', async () => {
  assert.deepEqual(await readBoundedJsonObject(request('{"email":"person@example.test"}'), 2048), { email: 'person@example.test' })
})
test('non-object/malformed/empty JSON is rejected without throwing', async () => {
  for (const body of ['null', '[]', 'true', '42', '"email"', '{', '', ' ']) {
    assert.equal(await readBoundedJsonObject(request(body), 2048), null)
  }
})
test('the cap is on UTF-8 bytes, not characters, including split multibyte input', async () => {
  const bytes = new TextEncoder().encode('{"name":"é"}')
  const stream = new ReadableStream({ start(c) { for (const b of bytes) c.enqueue(Uint8Array.of(b)); c.close() } })
  assert.deepEqual(await readBoundedJsonObject(request(stream), bytes.length), { name: 'é' })
  assert.equal(await readBoundedJsonObject(request(bytes), bytes.length - 1), null)
  assert.equal(await readBoundedJsonObject(request(Uint8Array.of(0xff)), 2048), null)
})
test('oversized streamed body stops reading and cancels the stream, even with a misleading length', async () => {
  let cancelled = false
  const stream = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(2049)) }, cancel() { cancelled = true } })
  assert.equal(await readBoundedJsonObject(request(stream, { 'content-length': '1' }), 2048), null)
  assert.equal(cancelled, true)
})
test('oversized declared length rejects without parsing', async () => {
  assert.equal(await readBoundedJsonObject(request('{}', { 'content-length': '2049' }), 2048), null)
})
test('both sign-in OTP handlers use the bounded reader before accessing fields', () => {
  const src = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
  for (const name of ['handleRequestEmailLoginOtp', 'handleVerifyEmailLoginOtp']) {
    const handler = src.slice(src.indexOf('async function ' + name)).split('\nasync function ')[0]
    assert.match(handler, /const body = await readBoundedJsonObject\(req, 2048\)/)
    assert.ok(handler.indexOf('if (!body)') < handler.indexOf('body.email'))
    assert.doesNotMatch(handler, /await req\.text\(\)/)
  }
})
