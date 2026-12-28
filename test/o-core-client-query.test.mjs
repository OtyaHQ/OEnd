import test from 'node:test'
import assert from 'node:assert/strict'
import { coreRequest } from '../ai-worker/src/core-client.mjs'

function fixture() {
  const requests = []
  const env = {
    OTYA_AI_CORE_SERVICE_TOKEN: 'fixture-token-'.repeat(3),
    CORE: { async fetch(request) {
      requests.push(request)
      return Response.json({ ok: true })
    } },
  }
  return { env, requests }
}

test('core client accepts normal scheduled report windows', async () => {
  const { env, requests } = fixture()
  for (const window of ['-24 hours', '-1 hour', '-7 days']) {
    await coreRequest(env, 'operations-snapshot', { query: { window, limit: '6' } })
    const query = new URL(requests.at(-1).url).searchParams
    assert.equal(query.get('window'), window)
    assert.equal(query.get('limit'), '6')
  }
  assert.equal(requests.length, 3)
})

test('core client rejects CR and LF before the private service call', async () => {
  const { env, requests } = fixture()
  for (const window of ['-1 hour\r', '-1 hour\n', '-1\r\nhour', 'x'.repeat(33)]) {
    await assert.rejects(coreRequest(env, 'operations-snapshot', { query: { window } }), /core_api_query_invalid/)
  }
  assert.equal(requests.length, 0)
})

test('core client preserves the route and query allowlists', async () => {
  const { env, requests } = fixture()
  await assert.rejects(coreRequest(env, 'not-allowed'), /core_api_path_not_allowed/)
  await assert.rejects(coreRequest(env, 'operations-snapshot', { query: { token: 'fixture' } }), /core_api_query_not_allowed/)
  assert.equal(requests.length, 0)
})
