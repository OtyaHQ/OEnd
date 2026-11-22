import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('owner external writes are atomically claimed in D1 before provider execution', () => {
  const source = read('ai-worker/src/owner-actions.mjs')

  assert.match(source, /async function claimExecution\(env, action\)/)
  assert.match(source, /INSERT INTO owner_action_executions/)
  assert.match(source, /ON CONFLICT\(id\) DO NOTHING/)
  assert.match(source, /result\?\.meta\?\.changes/)

  const approve = source.match(/async function approve\(env, body\)[\s\S]*?\n}\n\nasync function cancel/)?.[0] ?? ''
  assert.ok(approve, 'approve implementation must be present')
  assert.ok(
    approve.indexOf('await claimExecution(env, action)') < approve.indexOf('await execute(env, action)'),
    'D1 must claim the action before any external provider write',
  )
})

test('owner email uses a stable OID idempotency key and bounded private service call', () => {
  const source = read('ai-worker/src/owner-actions.mjs')
  const client = read('ai-worker/src/oid-mail-client.mjs')
  const oid = read('auth-worker/src/production-entrypoint.ts')

  assert.match(source, /sendOtyaOwnerReport/)
  assert.match(source, /idempotencyKey: `o\/owner-action\/\$\{action\.id\}`/)
  assert.doesNotMatch(source, /RESEND_API_KEY|api\.resend\.com/)
  assert.match(client, /OID_TIMEOUT_MS = 12_000/)
  assert.match(client, /AbortSignal\.timeout\(OID_TIMEOUT_MS\)/)
  assert.match(client, /idempotencyKey/)
  assert.match(oid, /sendResendEmail\(env\.RESEND_API_KEY/)
  assert.match(oid, /idempotencyKey,/)
})

test('owner action execution ledger is migration-owned and fails closed if D1 is unavailable', () => {
  const migration = read('migrations/0005_owner_action_execution_guard.sql')
  const source = read('ai-worker/src/owner-actions.mjs')

  assert.match(migration, /CREATE TABLE IF NOT EXISTS owner_action_executions/)
  assert.match(migration, /id TEXT PRIMARY KEY/)
  assert.doesNotMatch(source, /CREATE TABLE IF NOT EXISTS owner_action_executions/)
  assert.match(source, /D1 execution guard is not configured/)
})
