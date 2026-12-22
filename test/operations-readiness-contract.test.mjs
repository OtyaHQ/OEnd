import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('operations migration provides durable notification, security and queue evidence', () => {
  const sql = read('migrations/0007_operations_and_notifications.sql')
  for (const table of [
    'notification_events',
    'notification_reads',
    'security_events',
    'operational_events',
    'queue_delivery_events',
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`))
  }
  assert.doesNotMatch(sql, /\bDROP\s+TABLE\b/i)
  assert.doesNotMatch(sql, /\bDELETE\s+FROM\b/i)
})

test('notification inbox keeps read state per user and enforces authenticated visibility', () => {
  const route = read('src/app/api/notifications/route.ts')
  assert.match(route, /verifyJwtViaService/)
  assert.match(route, /LEFT JOIN notification_reads/)
  assert.match(route, /ne\.user_id IS NULL AND ne\.device_id IS NULL/)
  assert.match(route, /WHERE id = \?[\s\S]*user_id IS NULL AND device_id IS NULL/)
  assert.match(route, /MAX_LIMIT = 100/)
})

test('admin elevation and session end write privacy-safe security audit events', () => {
  const route = read('src/app/api/admin/session/route.ts')
  assert.match(route, /recordSecurityEvent/)
  assert.match(route, /admin_session_elevated/)
  assert.match(route, /admin_session_ended/)
  assert.match(route, /correlationId: request\.headers\.get\('CF-Ray'\)/)
  const auditBlock = route.slice(route.indexOf('async function auditAdminSession'), route.indexOf('export async function GET'))
  assert.doesNotMatch(auditBlock, /otp/i)
  assert.doesNotMatch(auditBlock, /password/i)
  assert.doesNotMatch(auditBlock, /CF-Connecting-IP/)
})

test('push queue persists outcomes without replaying partial-success broadcasts', () => {
  const queue = read('src/queue-worker.mjs')
  assert.match(queue, /INSERT INTO queue_delivery_events/)
  assert.match(queue, /const retry = sent === 0 && transientFailed > 0/)
  assert.match(queue, /const outcome = retry \? 'retry' : failed > 0 \? 'partial' : 'success'/)
  assert.match(queue, /if \(evidence\.retry === true\) message\.retry\(\)/)
  assert.match(queue, /else message\.ack\(\)/)
})

test('production health records incident and recovery transitions without heartbeat spam', () => {
  const entry = read('src/entrypoint.mjs')
  assert.match(entry, /recordRuntimeOperationalEvent/)
  assert.match(entry, /production_health_incident/)
  assert.match(entry, /production_health_recovered/)
  assert.match(entry, /if\(signature===previousIncident\)return/)
})

test('normal Core deploy validates migrations but never applies remote D1 automatically', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.match(pkg.scripts.check, /verify:migrations/)
  assert.match(pkg.scripts.predeploy, /verify:migrations/)
  assert.doesNotMatch(pkg.scripts.predeploy, /migrations apply|--remote/)
  assert.match(pkg.scripts['migrate:remote:apply'], /require-remote-d1-migration-approval/)
  assert.match(pkg.scripts['migrate:remote:apply'], /wrangler d1 migrations apply DB --remote/)
})

test('operations readiness is non-destructive and checks production recovery primitives', () => {
  const workflow = read('.github/workflows/operations-readiness.yml')
  assert.match(workflow, /wrangler d1 execute DB --remote --command 'SELECT name FROM d1_migrations ORDER BY name' --json/)
  assert.match(workflow, /wrangler d1 execute AUTH_DB --remote --command 'SELECT name FROM d1_migrations ORDER BY name' --json/)
  assert.match(workflow, /node scripts\/verify-live-migration-ledger\.mjs migrations/)
  assert.match(workflow, /node \.\.\/scripts\/verify-live-migration-ledger\.mjs migrations/)
  assert.match(workflow, /\$AUTH_MIGRATIONS/)
  assert.match(workflow, /wrangler(?:@[^\s]+)? d1 time-travel info otya-end-db/)
  assert.match(workflow, /wrangler(?:@[^\s]+)? d1 time-travel info otya-id-db/)
  assert.match(workflow, /wrangler(?:@[^\s]+)? d1 time-travel info o-prod-db/)
  assert.match(workflow, /wrangler(?:@[^\s]+)? d1 time-travel info otya-store-db/)
  assert.match(workflow, /wrangler(?:@[^\s]+)? d1 time-travel info otya-auth-db/)
  assert.match(workflow, /wrangler(?:@[^\s]+)? d1 time-travel info opoint-prod-db/)
  assert.match(workflow, /wrangler(?:@[^\s]+)? d1 time-travel info omy-prod-db/)
  assert.doesNotMatch(workflow, /time-travel restore/)
  assert.doesNotMatch(workflow, /d1 migrations apply/)
})

test('operations readiness checks OID consent tables and the exact additive migration ledger entry read-only', () => {
  const workflow = read('.github/workflows/operations-readiness.yml')
  const start = workflow.indexOf('      - name: Verify OID consent schema and migration ledger')
  const end = workflow.indexOf('      - name: Verify canonical OEnd OID and O D1 Time Travel recovery points', start)
  assert.ok(start >= 0 && end > start, 'OID consent schema check must run before recovery verification')
  const step = workflow.slice(start, end)
  assert.match(step, /id: oid_consent_schema/)
  assert.match(step, /d1\/database\/0501d1c1-7f7f-4760-9486-b594bae6436f\/query/)
  assert.match(step, /SELECT name FROM sqlite_master/)
  assert.match(step, /user_consents/)
  assert.match(step, /consent_events/)
  assert.match(step, /20261126_user_consent\.sql/)
  assert.match(step, /d1_migrations/)
  assert.match(workflow, /OID_CONSENT_SCHEMA: \$\{\{ steps\.oid_consent_schema\.outcome \}\}/)
  assert.match(workflow, /\$OID_CONSENT_SCHEMA/)
  assert.doesNotMatch(step, /\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/i)
  assert.match(workflow, /diagnostic only: it never applies migrations or restores a database/)
})
