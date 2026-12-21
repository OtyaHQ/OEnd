import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Next mobile owner action endpoint binds approval to an exact action and trusted device', () => {
  const route = read('src/app/api/owner/ai/action/[operation]/route.ts')
  const actions = read('ai-worker/src/owner-actions.mjs')

  assert.match(route, /verifyOwnerGrant/)
  assert.match(route, /\/auth\/admin\/verify-grant/)
  assert.match(route, /X-OTYA-Owner-Grant/)
  assert.match(route, /const deviceId = request\.headers\.get\('X-OTYA-Device-ID'\)/)
  assert.match(route, /'X-OTYA-Device-ID': deviceId/)
  assert.match(route, /!grant \|\| !deviceId/)
  assert.match(route, /operation !== 'approve' && operation !== 'cancel' && operation !== 'status'/)
  assert.match(route, /method: statusOnly \? 'GET' : 'POST'/)
  assert.match(route, /body: statusOnly \? undefined : JSON.stringify\(upstreamBody\)/)
  assert.match(route, /A valid action ID is required/)
  assert.match(route, /A valid approval token is required/)
  assert.match(route, /approval_token: approvalToken/)
  assert.match(route, /\/api\/admin\/ai\/actions\/\$\{operation\}/)
  assert.match(route, /X-OTYA-Channel': 'next-android'/)

  assert.match(actions, /Action ID and approval token are required/)
  assert.match(actions, /action\.approval_token !== token/)
  assert.match(actions, /Owner action was already claimed/)
  assert.match(actions, /sendOtyaOwnerReport/)
  assert.match(actions, /idempotencyKey: `o\/owner-action\/\$\{action\.id\}`/)
})

test('mobile resolves an ambiguous response with a read-only status call, not a second write', () => {
  const api = read('apps/o/lib/core/network/o_owner_api.dart')
  assert.match(api, /action = await _resolveActionStatus\(id\)/)
  const lookup = api.slice(api.indexOf('Future<Map<String, dynamic>?> _resolveActionStatus'), api.indexOf('Map<String, dynamic>? _actionMap'))
  assert.match(lookup, /\/api\/owner\/ai\/action\/status/)
  assert.doesNotMatch(lookup, /action\/approve|action\/cancel|approval_token/)
  assert.match(api, /outcome of \$summary is not confirmed/)
})
