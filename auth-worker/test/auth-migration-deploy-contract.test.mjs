import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const wrangler = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
const workflow = readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8')

test('OID Auth D1 registers the additive migrations directory', () => {
  assert.match(wrangler, /database_name\s*=\s*"otya-id-db"[\s\S]*?migrations_dir\s*=\s*"migrations"/)
})

test('the explicitly authorized OID deployment inspects and applies D1 migrations before deploying code', () => {
  const start = workflow.indexOf('  deploy-oid:')
  const end = workflow.indexOf('  deploy-o:', start)
  assert.ok(start >= 0 && end > start, 'OID deployment job must exist')
  const job = workflow.slice(start, end)
  const repair = job.indexOf('bash scripts/repair-remote-schema.sh')
  const list = job.indexOf('npx wrangler d1 migrations list otya-id-db --remote')
  const apply = job.indexOf('npx wrangler d1 migrations apply otya-id-db --remote')
  const deploy = job.indexOf('npx wrangler deploy')
  assert.ok(repair >= 0)
  assert.ok(list > repair)
  assert.ok(apply > list)
  assert.ok(deploy > apply)
  assert.match(job, /needs.authorize-deploy.result == 'success'/)
  assert.match(job, /needs.plan-deploy.outputs.oid == 'true'/)
})


const repair = readFileSync(new URL('../scripts/repair-remote-schema.sh', import.meta.url), 'utf8')

test('OID repair reconciles the already-materialized username migration safely', () => {
  const usernameIndex = repair.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_ci')
  const ledgerTable = repair.indexOf('CREATE TABLE IF NOT EXISTS d1_migrations')
  const ledgerGuard = repair.indexOf('has_column d1_migrations name')
  const migrationInsert = repair.indexOf('INSERT OR IGNORE INTO d1_migrations(name)')
  assert.ok(usernameIndex >= 0)
  assert.ok(ledgerTable > usernameIndex, 'the username schema must be repaired before ledger reconciliation')
  assert.ok(ledgerGuard > ledgerTable, 'the ledger table must exist before its schema is checked')
  assert.ok(migrationInsert > ledgerGuard, 'the migration is marked only after ledger compatibility is checked')
  assert.match(repair, /CREATE TABLE IF NOT EXISTS d1_migrations\s*\([\s\S]*?id INTEGER PRIMARY KEY AUTOINCREMENT,[\s\S]*?name TEXT UNIQUE,[\s\S]*?applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL/)
  assert.match(repair, /has_column d1_migrations name/)
  assert.match(repair, /INSERT OR IGNORE INTO d1_migrations\(name\)/)
  assert.match(repair, /20260905_add_username\.sql/)
  assert.match(repair, /pragma_table_info\('users'\)[\s\S]*username_changed_at/)
  assert.match(repair, /sqlite_master[\s\S]*idx_users_username_ci/)
  assert.match(repair, /any\(\.name == "20260905_add_username\.sql"\)/)
})


test('OID production migration requires a Time Travel recovery bookmark before schema repair', () => {
  const start = workflow.indexOf('  deploy-oid:')
  const end = workflow.indexOf('  deploy-o:', start)
  assert.ok(start >= 0 && end > start)
  const job = workflow.slice(start, end)
  const bookmark = job.indexOf('Verify OID D1 Time Travel recovery bookmark')
  const repair = job.indexOf('bash scripts/repair-remote-schema.sh')
  const apply = job.indexOf('npx wrangler d1 migrations apply otya-id-db --remote')
  assert.ok(bookmark >= 0, 'OID deployment must check its native recovery bookmark')
  assert.ok(repair > bookmark, 'recovery must be verified before schema repair')
  assert.ok(apply > repair, 'migrations must remain after the non-destructive repair')
  assert.match(job, /d1\/database\/0501d1c1-7f7f-4760-9486-b594bae6436f\/time_travel\/bookmark/)
  assert.match(job, /\.result\.bookmark \| type == "string" and length > 0/)
})
