import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Otya Space exposes the same authenticated OID marketing preference', () => {
  const page = read('src/app/account/settings/page.tsx')
  const consent = read('auth-worker/src/consent.ts')
  const consentSchema = read('auth-worker/migrations/20261126_user_consent.sql')

  assert.match(page, /accountFetch\('consent'/)
  assert.match(page, /method: 'PATCH',[\s\S]*marketing_consent: enabled/)
  assert.match(page, /checked=\{marketingConsent\}/)
  assert.match(page, /disabled=\{!consentLoaded \|\| busy\}/)
  assert.match(page, /Otya/)
  assert.match(page, /Account verification, password resets, security alerts and essential service messages remain separate/i)
  assert.match(consentSchema, /marketing_consent INTEGER NOT NULL DEFAULT 0 CHECK/)
  assert.doesNotMatch(consent, /CREATE TABLE IF NOT EXISTS user_consents/)
  assert.match(consent, /marketing_consent <> \?/)
  assert.match(consent, /body\.marketing_consent \? 'accepted' : 'withdrawn'/)
})

test('live re-engagement remains fail-closed until unsubscribe and suppression exist', () => {
  const route = read('src/app/api/notifications/reengage/route.ts')

  assert.match(route, /marketingEnabled: false/)
  assert.match(route, /unsubscribe state are not persisted/)
  assert.match(route, /Live re-engagement sending is disabled/)
  assert.match(route, /409/)
  assert.doesNotMatch(route, /sendResendEmail|api\.resend\.com\/emails/)
})

test('communications standard documents the current preference and delivery limitations', () => {
  const standard = read('docs/architecture/COMMUNICATIONS_STANDARD.md')

  assert.match(standard, /one ecosystem-wide marketing preference \(default off\)/)
  assert.match(standard, /public one-click unsubscribe token endpoint/)
  assert.match(standard, /durable communication outbox/)
  assert.match(standard, /Otya Space also exposes the same OID preference/)
})
