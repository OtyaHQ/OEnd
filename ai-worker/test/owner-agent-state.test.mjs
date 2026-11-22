import test from 'node:test'
import assert from 'node:assert/strict'
import {
  attachOwnerRuntimeStatus,
  consumeOwnerChatQuota,
  isOwnerAgentAuthorized,
  isOwnerChatRequest,
  isOwnerConsolePath,
  ownerAgentRuntimeSnapshot,
  ownerAgentScope,
  recordOwnerAgentRequest,
} from '../src/owner-agent-state.mjs'

class MemoryDurableStorage {
  constructor() {
    this.rows = new Map()
    this.serial = Promise.resolve()
  }

  async get(key) {
    const value = this.rows.get(key)
    return value === undefined ? undefined : structuredClone(value)
  }

  async put(key, value) {
    this.rows.set(key, structuredClone(value))
  }

  async transaction(callback) {
    const operation = this.serial.then(() => callback(this))
    this.serial = operation.catch(() => undefined)
    return operation
  }
}

const secret = 'owner-runtime-test-secret-with-sufficient-entropy'
const request = (headers = {}) => new Request('https://o.internal/api/admin/ai/console/chat', {
  method: 'POST',
  headers: {
    'X-OTYA-Internal-Secret': secret,
    'X-OTYA-Admin-ID': 'primary',
    ...headers,
  },
  body: JSON.stringify({ message: 'do not persist this content' }),
})

test('owner runtime requires the private service token and primary owner scope', () => {
  assert.equal(isOwnerAgentAuthorized(request(), secret), true)
  assert.equal(isOwnerAgentAuthorized(request({ 'X-OTYA-Internal-Secret': 'wrong' }), secret), false)
  assert.equal(isOwnerAgentAuthorized(request({ 'X-OTYA-Internal-Secret': '' }), secret), false)
  assert.equal(ownerAgentScope(request()), 'primary')
  assert.equal(ownerAgentScope(request({ 'X-OTYA-Admin-ID': 'attacker' })), null)
  assert.equal(isOwnerConsolePath('/api/admin/ai/console/chat'), true)
  assert.equal(isOwnerConsolePath('/api/admin/ai/actions/approve'), false)
  assert.equal(isOwnerChatRequest(request(), '/api/admin/ai/console/chat'), true)
  assert.equal(isOwnerChatRequest(new Request('https://o.internal/api/admin/ai/console/chat'), '/api/admin/ai/console/chat'), false)
})

test('owner chat quota is atomic under concurrent requests', async () => {
  const storage = new MemoryDurableStorage()
  const attempts = await Promise.all(
    Array.from({ length: 45 }, () => consumeOwnerChatQuota(storage, 1_800_000_000_000)),
  )
  assert.equal(attempts.filter(x => x.allowed).length, 30)
  assert.equal(attempts.filter(x => !x.allowed).length, 15)
  assert.equal(attempts.filter(x => x.allowed).at(-1).remaining, 0)
  assert.equal(attempts.find(x => !x.allowed).retryAfterSeconds, 60)
  const reset = await consumeOwnerChatQuota(storage, 1_800_000_061_000)
  assert.equal(reset.allowed, true)
  assert.equal(reset.remaining, 29)
})

test('durable runtime metrics store metadata only, never request text or credentials', async () => {
  const storage = new MemoryDurableStorage()
  await recordOwnerAgentRequest(storage, {
    path: '/api/admin/ai/console/chat',
    status: 200,
    durationMs: 42,
    now: 1_800_000_000_000,
  })
  const snapshot = await ownerAgentRuntimeSnapshot(storage)
  assert.equal(snapshot.ready, true)
  assert.equal(snapshot.persistence, 'sqlite')
  assert.equal(snapshot.requestsTotal, 1)
  assert.equal(snapshot.lastRoute, '/api/admin/ai/console/chat')
  const serialized = JSON.stringify([...storage.rows.entries()])
  assert.doesNotMatch(serialized, /do not persist this content|owner-runtime-test-secret/)
  assert.doesNotMatch(serialized, /message|authorization|token/i)
})

test('status response exposes only bounded durable runtime health metadata', async () => {
  const storage = new MemoryDurableStorage()
  const original = new Response(JSON.stringify({ ok: true, status: { services: { ai: 'ready' } } }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
  const response = await attachOwnerRuntimeStatus(original, storage)
  const body = await response.json()
  assert.equal(body.status.services.ai, 'ready')
  assert.equal(body.status.durable_runtime.provider, 'cloudflare-durable-object')
  assert.equal(body.status.durable_runtime.scope, 'one-instance-per-owner')
  assert.equal(response.headers.get('cache-control'), 'no-store')
})
