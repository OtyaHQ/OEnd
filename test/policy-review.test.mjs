import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPolicyReview, policyAcknowledgementPayload } from '../src/lib/policy-review.mjs'

const current = { ok: true, terms_version: '2026-11-24', privacy_version: '2026-11-24' }
const accepted = { terms_accepted: 1, privacy_accepted: 1, terms_version: '2026-11-24', privacy_version: '2026-11-24' }
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('current consent needs no new acknowledgement', () => {
  const review = readPolicyReview({ ...current, consent: accepted })
  assert.deepEqual(review, { termsVersion: '2026-11-24', privacyVersion: '2026-11-24', needsTerms: false, needsPrivacy: false })
  assert.deepEqual(policyAcknowledgementPayload(review), {})
})

test('old or missing versions prompt review without changing marketing', () => {
  const review = readPolicyReview({ ...current, terms_version: '2026-12-22', consent: { ...accepted, marketing_consent: 0 } })
  assert.equal(review.needsTerms, true)
  assert.equal(review.needsPrivacy, false)
  assert.deepEqual(policyAcknowledgementPayload(review), { terms_accepted: true, terms_version: '2026-12-22' })
  const missing = readPolicyReview({ ...current, consent: { terms_accepted: 0, privacy_accepted: 0, marketing_consent: 1 } })
  assert.equal(missing.needsTerms, true)
  assert.equal(missing.needsPrivacy, true)
  assert.deepEqual(policyAcknowledgementPayload(missing), { terms_accepted: true, terms_version: '2026-11-24', privacy_accepted: true, privacy_version: '2026-11-24' })
})

test('malformed or unavailable status is not treated as accepted', () => {
  for (const value of [null, {}, { ...current, consent: [] }, { ...current, privacy_version: null, consent: accepted }, { ...current, ok: false, consent: accepted }]) assert.equal(readPolicyReview(value), null)
})

test('registration and policy notices use public legal links on the apex site', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  const notice = read('src/components/PolicyReviewNotice.tsx')
  const router = read('src/production-router.mjs')
  for (const source of [signIn, notice]) {
    assert.ok(source.includes('https://otya.site/terms/'))
    assert.ok(source.includes('https://otya.site/privacy/'))
  }
  assert.ok(signIn.includes('checked={terms && privacy}'))
  assert.ok(router.includes('(?:terms|privacy|delete-account)'))
  assert.ok(router.includes("redirectToHost(url, APP_HOST, url.pathname.replace"))
  assert.ok(read('src/components/OtyaSpaceChrome.tsx').includes('<PolicyReviewNotice />'))
})

test('temporary account-session failures offer retry instead of redirecting to sign-in', () => {
  const gate = read('src/components/OtyaSpaceGate.tsx')
  assert.ok(gate.includes("response.status === 401 || (response.ok && session.authenticated === false)"))
  assert.ok(gate.includes('Space is temporarily unavailable'))
  assert.ok(gate.includes('controller.abort()'))
  assert.ok(gate.includes('if (!cancelled) setUnavailable(true)'))
})
