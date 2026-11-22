import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Resend webhook runtime uses the migration-owned event table without DDL per callback', () => {
  const source = read('src/production-entrypoint.ts')
  const claim = source.match(/async function claimResendWebhookEvent\\([\\s\\S]*?\\n}\\n\\nasync function handleOtyaResendWebhook/)?.[0] ?? ''
  assert.ok(claim, 'the bounded event-claim function must exist')
  assert.match(claim, /INSERT OR IGNORE INTO resend_webhook_events/)
  assert.doesNotMatch(claim, /CREATE TABLE|CREATE INDEX|ALTER TABLE/)
  const schema = read('schema.sql')
  const repair = read('scripts/repair-remote-schema.sh')
  assert.match(schema, /CREATE TABLE IF NOT EXISTS resend_webhook_events/)
  assert.match(repair, /CREATE TABLE IF NOT EXISTS resend_webhook_events/)
  assert.match(repair, /CREATE INDEX IF NOT EXISTS idx_resend_webhook_events_type_received/)
})
