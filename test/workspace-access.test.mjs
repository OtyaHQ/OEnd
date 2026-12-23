import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveWorkspaceAccess } from '../src/lib/workspace-access.mjs'

const ownerEmails = new Set(['owner@example.test'])
const user = { id: 'subject-1', email: 'owner@example.test', is_verified: 1 }
const accessToken = 'synthetic-token'
const member = { status: 'ACTIVE', company_status: 'ACTIVE', company_id: 'company-1' }
const resolve = (overrides = {}) => resolveWorkspaceAccess({ user, ownerEmails, accessToken, ...overrides })
function point(memberships, userId = user.id) {
  return { async fetch(request) {
    assert.equal(request.url, 'https://opoint.internal/v1/me')
    assert.equal(request.headers.get('Authorization'), 'Bearer synthetic-token')
    return Response.json({ data: { userId, memberships } })
  } }
}
test('verified owner and active member are discoverable independently', async () => {
  assert.deepEqual(await resolve({ point: point([member]) }), { owner: true, opoint: 'active' })
  assert.deepEqual(await resolve({ point: point([]) }), { owner: true, opoint: 'none' })
  assert.deepEqual(await resolve({ user: { ...user, email: 'staff@example.test' }, point: point([member]) }), { owner: false, opoint: 'active' })
})
test('unverified or unrelated public users never get owner or membership entitlements', async () => {
  assert.deepEqual(await resolve({ user: { ...user, is_verified: 0 }, point: point([{ ...member, status: 'PENDING' }]) }), { owner: false, opoint: 'none' })
  assert.deepEqual(await resolve({ user: { ...user, email: 'public@example.test' }, point: point([{ ...member, company_status: 'SUSPENDED' }]) }), { owner: false, opoint: 'none' })
  assert.deepEqual(await resolve({ point: point([member], 'different-subject') }), { owner: true, opoint: 'unavailable' })
  assert.deepEqual(await resolve({ user: null, point: point([member]) }), { owner: false, opoint: 'unavailable' })
})
test('unavailable membership cannot be reported as authorized, owner discovery remains independent', async () => {
  assert.deepEqual(await resolve(), { owner: true, opoint: 'unavailable' })
  assert.deepEqual(await resolve({ point: { fetch: async () => Response.json({}, { status: 403 }) } }), { owner: true, opoint: 'unavailable' })
  assert.deepEqual(await resolve({ point: { fetch: async () => { throw new Error('offline') } } }), { owner: true, opoint: 'unavailable' })
  assert.deepEqual(await resolve({ accessToken: '' }), { owner: false, opoint: 'unavailable' })
})
test('account workspace endpoint uses only verified identity, private binding and no-store response', () => {
  const route = readFileSync(new URL('../src/app/api/account-session/[...path]/route.ts', import.meta.url), 'utf8')
  const view = readFileSync(new URL('../src/components/WorkspaceDirectory.tsx', import.meta.url), 'utf8')
  assert.match(route, /isWorkspaceProbe && request.method !== 'GET'/)
  assert.match(route, /if \(isWorkspaceProbe\) \{/)
  assert.match(route, /staffAccess\(data.user, accessToken\)/)
  assert.match(route, /ownerEmails: adminEmails\(bindings\)/)
  assert.match(route, /point: bindings.OPOINT_API/)
  assert.match(route, /workspace \}, \{ headers: \{ 'Cache-Control': 'private, no-store'/)
  assert.match(view, /access\?\.owner && <ProductCard title="O"/)
  assert.match(view, /access\?\.owner \|\| access\?\.opoint === 'active'/)
  assert.match(view, /\(access\?\.owner \|\| access\?\.opoint === 'active'\) && <section aria-labelledby="company-tools-heading">/)
  assert.match(view, /<ProductCard product="opoint" title="Atlas"/)
  assert.doesNotMatch(view, /Use your installed company app|Use your installed O app/)
  assert.match(view, /channelNote="Web workspace only\. Access will be offered here after the authenticated browser release is verified\./)
  assert.doesNotMatch(view, /title="OWeb"/)
  assert.doesNotMatch(view, /opoint\.otya\.site|\/admin\/ai/)
})
