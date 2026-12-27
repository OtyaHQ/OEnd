import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const wrangler = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
const scheduled = readFileSync(new URL('../src/scheduled-entry.mjs', import.meta.url), 'utf8')
const backupDispatch = readFileSync(new URL('../src/backup-dispatch.mjs', import.meta.url), 'utf8')

test('O uses one hourly cron trigger as its only scheduled slot', () => {
  assert.match(wrangler, /^\[triggers\]$/m)
  assert.match(wrangler, /^crons\s*=\s*\["0 \* \* \* \*"\]$/m)
  assert.doesNotMatch(wrangler, /"0 5 \* \* \*"|"0 6 \* \* 1"/)
})

test('O preserves the prior daily and weekly UTC report times under the hourly trigger', () => {
  assert.match(scheduled, /event\.cron!=='0 \* \* \* \*'/)
  assert.match(scheduled, /scheduledDate\.getUTCHours\(\)===5/)
  assert.match(scheduled, /daily\(runtimeEnv,scheduledTime\)/)
  assert.match(scheduled, /churnSignals\(runtimeEnv\)/)
  assert.match(scheduled, /scheduledDate\.getUTCHours\(\)===6&&scheduledDate\.getUTCDay\(\)===1/)
  assert.match(scheduled, /weekly\(runtimeEnv,scheduledTime\)/)
  assert.match(scheduled, /urgent\(runtimeEnv,scheduledTime\)/)
})

test('O scheduled tasks fail independently and log a bounded sanitized reason', () => {
  assert.ok(scheduled.includes('Promise.all(tasks.map(async ([name,run])=>'))
  assert.ok(scheduled.includes('catch(error)'))
  assert.ok(scheduled.includes('crashEmailDetail(error.message,180)'))
  assert.ok(scheduled.includes("console.error('[O scheduled] Task failed:',name,reason)"))
})

test('O dispatches exactly the six current and legacy D1 bookmark workflows at 04:00 UTC', () => {
  assert.ok(wrangler.includes('binding = "OBACKUP_WORKFLOW"'))
  assert.ok(wrangler.includes('script_name = "obackup"'))
  assert.ok(scheduled.includes('dispatchDailyD1Backups({'))
  assert.ok(backupDispatch.includes('workflow.createBatch({ instances })'))
  assert.ok(backupDispatch.includes('DUPLICATE_INSTANCE_ID = 10405'))
  assert.ok(backupDispatch.includes('alreadyCompleteCount'))
  assert.ok(scheduled.includes('scheduledDate.getUTCHours()===4&&scheduledDate.getUTCMinutes()===0'))

  const targetBlock = scheduled.match(/const DAILY_D1_BACKUP_TARGETS=\[([\s\S]*?)\n\]/)
  assert.ok(targetBlock, 'daily backup target list must exist')
  const targets = [...targetBlock[1].matchAll(/\['([^']+)','([^']+)'\]/g)]
    .map(([, databaseName, key]) => [databaseName, key])

  assert.deepEqual(targets, [
    ['otya-end-db', 'oend'],
    ['otya-id-db', 'oid'],
    ['o-prod-db', 'o'],
    ['opoint-prod-db', 'opoint'],
    ['otya-store-db', 'legacy-core'],
    ['otya-auth-db', 'legacy-auth'],
  ])
  assert.ok(backupDispatch.includes('id: "o-backup-" + dateKey + "-" + key'))
})

test('O Worker public and preview subdomains are disabled in top-level Wrangler configuration', () => {
  assert.match(wrangler, /^workers_dev = false$/m)
  assert.match(wrangler, /^preview_urls = false$/m)
  assert.ok(wrangler.indexOf('workers_dev = false') < wrangler.indexOf('[triggers]'))
  assert.ok(wrangler.indexOf('preview_urls = false') < wrangler.indexOf('[triggers]'))
})


test('O uses the active configured text model for reports and fallbacks', () => {
  const model = '@cf/zai-org/glm-4.7-flash'
  assert.ok(wrangler.includes('OTYA_AI_MODEL = "' + model + '"'))
  assert.ok(wrangler.includes('OTYA_REPORT_MODEL = "' + model + '"'))
  for (const path of ['index.mjs', 'support-email.mjs', 'owner-console.mjs', 'scheduled-entry.mjs']) {
    const source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
    assert.ok(source.includes(model), path + ' must have an active fallback')
    assert.ok(!source.includes('@cf/meta/llama-3.1-8b-instruct-' + 'fast'), path + ' must not use the retired model')
  }
  assert.match(readFileSync(new URL('../src/index.mjs', import.meta.url), 'utf8'), /model = env\.OTYA_AI_MODEL \|\| DEFAULT_MODEL/)
})
