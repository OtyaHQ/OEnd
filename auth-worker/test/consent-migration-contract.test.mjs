import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../migrations/20261126_user_consent.sql', import.meta.url), 'utf8')
const implementation = readFileSync(new URL('../src/consent.ts', import.meta.url), 'utf8')

test('OID consent migration materializes the same additive schema used by the consent route', () => {
  for (const table of ['user_consents', 'consent_events']) {
    assert.match(migration, new RegExp('CREATE TABLE IF NOT EXISTS ' + table))
    assert.match(implementation, new RegExp('CREATE TABLE IF NOT EXISTS ' + table))
  }

  assert.match(migration, /marketing_consent INTEGER NOT NULL DEFAULT 0 CHECK \(marketing_consent IN \(0, 1\)\)/)
  assert.match(migration, /FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/g)
  assert.match(migration, /policy_type TEXT NOT NULL CHECK \(policy_type IN \('terms', 'privacy', 'marketing'\)\)/)
  assert.match(migration, /action TEXT NOT NULL CHECK \(action IN \('accepted', 'declined', 'withdrawn'\)\)/)
  assert.match(migration, /source TEXT NOT NULL CHECK \(source IN \('registration', 'account'\)\)/)
  assert.match(migration, /CREATE INDEX IF NOT EXISTS idx_consent_events_user_date/)
  assert.match(implementation, /marketing_consent INTEGER NOT NULL DEFAULT 0 CHECK \(marketing_consent IN \(0, 1\)\)/)
})

test('OID consent migration is additive and does not change existing account records', () => {
  assert.doesNotMatch(migration, /\bDROP\s+(TABLE|INDEX|COLUMN)\b/i)
  assert.doesNotMatch(migration, /\bDELETE\s+FROM\b/i)
  assert.doesNotMatch(migration, /\bUPDATE\s+users\b/i)
  assert.doesNotMatch(migration, /\bALTER\s+TABLE\s+users\b/i)
})
