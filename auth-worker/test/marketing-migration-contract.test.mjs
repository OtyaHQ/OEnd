import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../migrations/20261127_marketing_suppression_and_campaigns.sql', import.meta.url), 'utf8')

test('marketing migration creates suppression, campaign and per-recipient delivery tables', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS marketing_suppressions/)
  assert.match(migration, /CREATE TABLE IF NOT EXISTS product_update_campaigns/)
  assert.match(migration, /CREATE TABLE IF NOT EXISTS product_update_deliveries/)
  assert.match(migration, /USER_UNSUBSCRIBED/)
  assert.match(migration, /PROVIDER_COMPLAINT/)
  assert.match(migration, /List-Unsubscribe/i)
  assert.match(migration, /attempts INTEGER NOT NULL DEFAULT 0 CHECK \(attempts BETWEEN 0 AND 3\)/)
  assert.match(migration, /FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/)
  assert.match(migration, /PRIMARY KEY \(campaign_id, user_id\)/)
})

test('marketing migration is additive and does not rewrite account or product data', () => {
  assert.doesNotMatch(migration, /\bDROP\s+(TABLE|INDEX|COLUMN)\b/i)
  assert.doesNotMatch(migration, /\bDELETE\s+FROM\b/i)
  assert.doesNotMatch(migration, /\bUPDATE\s+users\b/i)
})
