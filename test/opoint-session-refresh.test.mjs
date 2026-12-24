import test from 'node:test'
import assert from 'node:assert/strict'
import { requestOpointSessionRefresh } from '../src/lib/opoint-proxy-policy.mjs'

const binding = (status, body) => ({ async fetch(request) {
  assert.equal(request.method, 'POST')
  assert.equal(request.redirect, 'manual')
  assert.deepEqual(await request.json(), { refresh_token: 'saved-refresh' })
  return new Response(JSON.stringify(body), { status })
} })

test('only confirmed invalid or absent refresh credentials end an Atlas web session', async () => {
  assert.equal(await requestOpointSessionRefresh({}, ''), null)
  assert.equal(await requestOpointSessionRefresh(binding(401, {}), 'saved-refresh'), null)
  for (const status of [403, 429, 503]) {
    await assert.rejects(requestOpointSessionRefresh(binding(status, {}), 'saved-refresh'))
  }
  await assert.rejects(requestOpointSessionRefresh(binding(200, {}), 'saved-refresh'))
  await assert.rejects(requestOpointSessionRefresh({ async fetch() { throw new Error('offline') } }, 'saved-refresh'))
})

test('successful Atlas web refresh returns both rotated credentials', async () => {
  assert.deepEqual(await requestOpointSessionRefresh(binding(200, { access_token: 'new-access', refresh_token: 'new-refresh' }), 'saved-refresh'), {
    accessToken: 'new-access', refreshToken: 'new-refresh',
  })
})
