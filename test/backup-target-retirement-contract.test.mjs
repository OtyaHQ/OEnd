import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DATABASE_TARGETS as backupTargets, resolveBackupTarget} from '../src/d1-backup-worker/targets.mjs'
import {DATABASE_TARGETS as exportTargets} from '../scripts/export-core-auth-d1.mjs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const sorted=v=>[...v].sort()
test('six current and audit-retained recovery targets agree across dispatcher, backup and export',()=>{
  const expected=sorted(['otya-end-db','otya-id-db','o-prod-db','opoint-prod-db','otya-store-db','otya-auth-db'])
  assert.deepEqual(sorted(backupTargets.map(x=>x.name)),expected)
  assert.deepEqual(sorted(exportTargets.map(x=>x.name)),expected)
  const config=read('wrangler.obackup.toml')
  assert.deepEqual(sorted([...config.matchAll(/^database_name = "([^"]+)"/gm)].map(m=>m[1])),expected)
  const dispatch=read('ai-worker/src/scheduled-entry.mjs').match(/const DAILY_D1_BACKUP_TARGETS=\[([\s\S]*?)\n\]/)
  assert.ok(dispatch)
  assert.deepEqual(sorted([...dispatch[1].matchAll(/\['([^']+)','([^']+)'\]/g)].map(m=>m[1])),expected)
  for(const name of ['omy-prod-db','omy-play-prod-db']) assert.equal(resolveBackupTarget({databaseName:name}),null)
  assert.doesNotMatch(config,/binding = "(?:OMY_DB|LEGACY_OMY_DB)"/)
  const release=read('.github/workflows/deploy.yml')
  assert.ok(release.includes('select(.type == "d1")] | length) == 6'))
  assert.ok(release.includes('any(.result.bindings[]; .name == "OMY_DB" or .name == "LEGACY_OMY_DB") | not'))
  assert.doesNotMatch(read('.github/workflows/operations-readiness.yml'),/d1 time-travel info omy(?:-play)?-prod-db/)
  assert.doesNotMatch(read('.github/workflows/backup-core-auth-d1.yml'),/steps\.export\.outputs\.(?:legacy_omy|omy)_/)
})
