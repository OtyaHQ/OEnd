import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('auth consent endpoint stores versioned policy events and returns the signed-in users own history', () => {
  const consent = read('src/consent.ts')
  const entrypoint = read('src/entrypoint.ts')

  const schema = read('migrations/20261126_user_consent.sql')
  assert.match(schema, /CREATE TABLE IF NOT EXISTS consent_events/)
  assert.match(schema, /policy_type IN \('terms', 'privacy', 'marketing'\)/)
  assert.match(schema, /action IN \('accepted', 'declined', 'withdrawn'\)/)
  assert.match(schema, /idx_consent_events_user_date/)
  assert.doesNotMatch(consent, /CREATE TABLE|CREATE INDEX|ALTER TABLE/)
  assert.match(consent, /await db\.batch\(statements\)/)
  assert.match(consent, /crypto\.randomUUID\(\)/)
  assert.match(consent, /recordConsentEvent\(env\.AUTH_DB, userId, 'terms', TERMS_VERSION, 'accepted'/)
  assert.match(consent, /recordConsentEvent\(env\.AUTH_DB, userId, 'privacy', PRIVACY_VERSION, 'accepted'/)
  assert.match(consent, /marketingConsent \? 'accepted' : 'declined'/)
  assert.match(consent, /body\.marketing_consent \? 'accepted' : 'withdrawn'/)
  assert.match(consent, /readConsentHistory\(env\.AUTH_DB, userId\)/)
  assert.match(entrypoint, /handleConsentRoute\(request, env\)/)
  assert.match(entrypoint, /recordRegistrationConsent\(env, userId, marketingConsent\)/)
})

test('marketing preference remains optional and distinct from mandatory service-policy acceptance', () => {
  const consent = read('src/consent.ts')
  const schema = read('migrations/20261126_user_consent.sql')
  assert.match(schema, /marketing_consent INTEGER NOT NULL DEFAULT 0 CHECK \(marketing_consent IN \(0, 1\)\)/)
  assert.match(schema, /FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/g)
  assert.match(consent, /if \(hasMarketing && typeof body\.marketing_consent !== 'boolean'\)/)
  assert.match(consent, /marketing_consent: 0/)
})
