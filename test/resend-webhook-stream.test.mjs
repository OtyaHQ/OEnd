import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { McpBodyTooLargeError, readBoundedUtf8 } from '../src/lib/mcp/transport.mjs'

test('signed webhook body round-trips original bytes including a BOM and split UTF-8', async () => {
  const bytes = new TextEncoder().encode('\ufeff{"message":"é🎉"}')
  const stream = new ReadableStream({start(c) { for (const b of bytes) c.enqueue(Uint8Array.of(b)); c.close() }})
  const raw = await readBoundedUtf8(new Response(stream), bytes.length, {preserveBom:true})
  assert.deepEqual(new TextEncoder().encode(raw),bytes)
})

test('signed webhook stream rejects dishonest lengths, malformed bytes, and over-limit chunks before retaining them', async () => {
  let cancelled=false
  const stream=new ReadableStream({ start(c){c.enqueue(new Uint8Array(262145))}, cancel(){cancelled=true} })
  await assert.rejects(readBoundedUtf8(new Response(stream,{headers:{'content-length':'1'}}),262144,{preserveBom:true}),McpBodyTooLargeError)
  assert.equal(cancelled,true)
  await assert.rejects(readBoundedUtf8(new Response(Uint8Array.of(0xc3)),262144,{preserveBom:true}),TypeError)
})

test('both Resend ingress handlers use the bounded raw-body reader before signature verification', () => {
  const gateway=readFileSync(new URL('../src/app/webhooks/route.ts',import.meta.url),'utf8')
  const oid=readFileSync(new URL('../auth-worker/src/production-entrypoint.ts',import.meta.url),'utf8')
  const internal=oid.slice(oid.indexOf('async function handleOtyaResendWebhook'),oid.indexOf('async function ensureIdentitySchema'))
  assert.match(gateway,/readBoundedUtf8\(req, MAX_BODY_BYTES, \{ preserveBom: true \}\)/)
  assert.match(internal,/readBoundedUtf8\(request, RESEND_WEBHOOK_MAX_BODY_BYTES, \{ preserveBom: true \}\)/)
  assert.doesNotMatch(gateway,/await req\.text\(\)/)
  assert.doesNotMatch(internal,/await request\.text\(\)/)
})
