import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const wrangler = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
const scheduled = readFileSync(new URL('../src/scheduled-entry.mjs', import.meta.url), 'utf8')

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

test('O scheduled tasks fail independently and log only task and error type', () => {
  assert.match(scheduled, /Promise\.all\(tasks\.map\(async \(\[name,run\]\)=>/)
  assert.match(scheduled, /catch\(error\)/)
  assert.match(scheduled, /error instanceof Error\?error\.name:'UnknownError'/)
})

test('O dispatches all eight OBackup bookmark workflows from the existing 04:00 UTC hourly trigger', () => {
  assert.ok(wrangler.includes('binding = "OBACKUP_WORKFLOW"'));
  assert.ok(wrangler.includes('script_name = "obackup"'));
  assert.ok(scheduled.includes("workflow.createBatch({instances})"));
  assert.ok(scheduled.includes("scheduledDate.getUTCHours()===4&&scheduledDate.getUTCMinutes()===0"));
  for (const name of [
    "otya-end-db",
    "otya-id-db",
    "o-prod-db",
    "opoint-prod-db",
    "omy-prod-db",
    "omy-play-prod-db",
    "otya-store-db",
    "otya-auth-db",
  ]) assert.ok(scheduled.includes("'" + name + "'"));
  assert.ok(scheduled.includes("obackup-"));
});
