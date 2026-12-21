import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadSpaceSummary } from '../src/lib/space-summary.mjs'

const user = { id: 'synthetic-id', email: null }
const json = (data, status = 200) => new Response(JSON.stringify(data), { status })
const ok = data => json({ ok: true, ...data })

test('a genuinely empty Space overview is different from an unavailable overview', async () => {
  const calls = []
  const summary = await loadSpaceSummary(async path => {
    calls.push(path)
    if (path === 'account') return ok({ user, identities: [], products: [] })
    if (path === 'sessions') return ok({ sessions: [] })
    return ok({ enabled: false })
  })
  assert.deepEqual(calls, ['account', 'sessions', '2fa/status'])
  assert.deepEqual(summary, { user, identities: [], products: [], sessions: [], twoFactorEnabled: false })
})

test('partial account or session service outages do not become zero records or disabled MFA', async () => {
  const summary = await loadSpaceSummary(async path => {
    if (path === 'account') return ok({
      user, identities: [], products: [],
      metadata_availability: { identities: false, products: false },
    })
    if (path === 'sessions') return json({ error: 'unavailable' }, 503)
    throw new Error('network failure')
  })
  assert.deepEqual(summary, { user, identities: null, products: null, sessions: null, twoFactorEnabled: null })
})

test('malformed success responses never imply empty sessions or disabled MFA', async () => {
  const summary = await loadSpaceSummary(async path => {
    if (path === 'account') return ok({ user, identities: [null], products: {} })
    if (path === 'sessions') return ok({ sessions: [{}] })
    return ok({ enabled: 'false' })
  })
  assert.deepEqual(summary, { user, identities: null, products: null, sessions: null, twoFactorEnabled: null })
})

test('a malformed account response stops supplementary requests', async () => {
  const calls = []
  await assert.rejects(loadSpaceSummary(async path => {
    calls.push(path)
    return ok({ user: {} })
  }), /account_summary_unavailable/)
  assert.deepEqual(calls, ['account'])
})

test('OID preserves the existing metadata lists and reports partial query failures', () => {
  const source = readFileSync(new URL('../auth-worker/src/account-profile.ts', import.meta.url), 'utf8')
  assert.match(source, /metadataAvailability\.identities = false/)
  assert.match(source, /metadataAvailability\.products = false/)
  assert.match(source, /return json\(\{ ok: true, user, identities, products, metadata_availability: metadataAvailability \}\)/)
})

test('Space overview bounds reads and labels unknown values without guessing', () => {
  const source = readFileSync(new URL('../src/app/space/page.tsx', import.meta.url), 'utf8')
  assert.match(source, /setTimeout\(\(\) => controller\.abort\(\), 12000\)/)
  assert.match(source, /sessions === null \? 'Unavailable' : String\(sessions\.length\)/)
  assert.match(source, /twoFactorEnabled === null \? 'Unavailable'/)
  assert.match(source, /Product activity unavailable/)
  assert.match(source, /role="alert"/)
})
