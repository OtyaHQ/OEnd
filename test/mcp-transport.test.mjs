import test from 'node:test'
import assert from 'node:assert/strict'
import { McpBodyTooLargeError, readBoundedUtf8, correlationId } from '../src/lib/mcp/transport.mjs'
import { INTERNAL_GITHUB_REPOSITORIES, INTERNAL_MCP_TOOL_NAMES, internalMcpArguments } from '../src/lib/mcp/internal-operations-policy.mjs'

test('shared MCP body reader preserves split UTF-8 code points at the byte boundary', async () => {
  const bytes = new TextEncoder().encode('Aé🎉')
  const stream = new ReadableStream({ start(controller) {
    for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
    controller.close()
  } })
  assert.equal(await readBoundedUtf8(new Response(stream), bytes.byteLength), 'Aé🎉')
})

test('shared MCP body reader cancels oversized chunks and rejects malformed UTF-8', async () => {
  let cancelled = false
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(17)) }, cancel() { cancelled = true } })
  await assert.rejects(readBoundedUtf8(new Response(stream), 16), McpBodyTooLargeError)
  assert.equal(cancelled, true)
  await assert.rejects(readBoundedUtf8(new Response(Uint8Array.of(0xc3)), 16), TypeError)
  await assert.rejects(readBoundedUtf8(new Response('x', { headers: { 'content-length': '17' } }), 16), McpBodyTooLargeError)
})

test('shared MCP policy permits only exact repositories, tool names and schemas', () => {
  assert.equal(INTERNAL_MCP_TOOL_NAMES.length, 5)
  assert.ok(Object.isFrozen(INTERNAL_GITHUB_REPOSITORIES))
  assert.deepEqual(INTERNAL_GITHUB_REPOSITORIES, ['OtyaHQ/OEnd', 'OtyaHQ/Omy', 'OtyaHQ/OPoint', 'OtyaHQ/.github'])
  for (const repository of INTERNAL_GITHUB_REPOSITORIES) {
    assert.deepEqual(internalMcpArguments('otya_github_repository_summary', { repository }), { repository })
  }
  assert.equal(internalMcpArguments('otya_github_repository_summary', { repository: 'other/repo' }), null)
  assert.equal(internalMcpArguments('otya_github_repository_summary', { repository: 'OtyaHQ/OEnd', token: 'fixture' }), null)
  assert.deepEqual(internalMcpArguments('otya_egosms_readiness', {}), {})
  assert.equal(internalMcpArguments('otya_egosms_readiness', { recipient: 'fixture' }), null)
  assert.equal(internalMcpArguments('execute', {}), null)
})

test('correlation IDs accept real Ray formats and discard arbitrary text', () => {
  assert.equal(correlationId(new Request('https://example.invalid', { headers: { 'CF-Ray': 'abcdef0123456789-KLA' } })), 'abcdef0123456789-KLA')
  assert.match(correlationId(new Request('https://example.invalid', { headers: { 'CF-Ray': 'injected-secret' } })), /^[0-9a-f-]{36}$/i)
})
