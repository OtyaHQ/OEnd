import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveStaffWebAccess } from '../src/lib/staff-web-policy.mjs'

const user = { id: 'u1', email: 'staff@example.com', is_verified: true }
const base = { user, ownerEmails: new Set(['owner@example.com']), accessToken: 'test' }
const point = (memberships, userId = 'u1') => ({
  fetch: async () => Response.json({ data: { userId, memberships } }),
})
const membership = { status: 'ACTIVE', company_status: 'ACTIVE', company_id: 'company' }
test('verified active staff or owner only, fail closed', async () => {
  assert.equal(await resolveStaffWebAccess(base), null)
  assert.equal(await resolveStaffWebAccess({...base, point: point([])}), null)
  assert.equal(await resolveStaffWebAccess({...base, point: point([membership], 'different')}), null)
  assert.equal(await resolveStaffWebAccess({...base, point: point([{...membership, status: 'SUSPENDED'}])}), null)
  assert.equal(await resolveStaffWebAccess({...base, user: {...user, is_verified: false}, point: point([membership])}), null)
  assert.equal((await resolveStaffWebAccess({...base, point: point([membership])})).opoint, 'active')
  assert.equal((await resolveStaffWebAccess({...base, user: {...user, email: 'owner@example.com'}})).owner, true)
})
test('both web session routes check staff membership before setting authenticated cookies', () => {
  const route = readFileSync(new URL('../src/app/api/account-session/[...path]/route.ts', import.meta.url), 'utf8')
  const probe = readFileSync(new URL('../src/app/api/account-session/session/route.ts', import.meta.url), 'utf8')
  assert.match(route, /if \(!await staffAccess\(data.user, accessToken\)\) return denyStaffSession/)
  assert.match(route, /if \(!await staffTokenAllowed\(auth, accessToken\)\)/)
  assert.match(route, /if \(!workspace\) return denyStaffSession/)
  assert.match(probe, /if \(!staff\) \{/)
  assert.match(route, /suffix === 'register'/)
})

test('staff sign-in does not offer registration or forward Google provisioning consent', () => {
  const page = readFileSync(new URL('../src/app/sign-in/page.tsx', import.meta.url), 'utf8')
  const route = readFileSync(new URL('../src/app/api/account-session/[...path]/route.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(page, /switchMode\('register'\)|setMode\('register'\)/)
  assert.match(page, /Private staff access/)
  assert.match(route, /if \(suffix === 'google'\) \{/)
  assert.match(route, /'terms_accepted', 'terms_version', 'privacy_accepted', 'privacy_version', 'marketing_consent'/)
})
