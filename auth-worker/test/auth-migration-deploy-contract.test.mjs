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
