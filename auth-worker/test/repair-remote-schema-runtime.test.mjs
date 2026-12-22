import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const repair = fileURLToPath(new URL('../scripts/repair-remote-schema.sh', import.meta.url))
const goodSchema = {
  users: 'id email otya_id username username_changed_at password_hash google_id name avatar_url is_verified phone_number phone_verified_at phone_verification_method recovery_email recovery_email_verified_at country_code locale timezone created_at updated_at'.split(' '),
  user_products: 'user_id product_id status first_seen_at last_seen_at'.split(' '),
  linked_identities: 'user_id provider provider_subject provider_username provider_email linked_at last_used_at'.split(' '),
  auth_security_events: 'event_type user_id status http_status request_id created_at'.split(' '),
  d1_migrations: ['id', 'name', 'applied_at'],
}

// This stand-in never contacts Cloudflare. All state and commands are synthetic.
const fakeNpx = `#!/usr/bin/env node
const fs = require('node:fs')
const state = JSON.parse(fs.readFileSync(process.env.REPAIR_STATE, 'utf8'))
const args = process.argv.slice(2)
const sql = args[args.indexOf('--command') + 1]
if (args[3] !== 'otya-id-db' || !args.includes('--remote')) process.exit(70)
state.calls.push(sql)
const save = () => fs.writeFileSync(process.env.REPAIR_STATE, JSON.stringify(state))
save()
const table = sql.match(/^PRAGMA table_info\\((\\w+)\\)$/)?.[1]
const emit = results => console.log(JSON.stringify([{success:true, results}]))
if (table) {
  const count = state.calls.filter(c => c === sql).length
  if (table === 'users') {
    if (state.mode === 'error-object' || (state.mode === 'transient' && count === 1)) {
      console.log(JSON.stringify({error: 'simulated upstream response'})); process.exit(0)
    }
    if (state.mode === 'failed-command') process.exit(1)
    if (state.mode === 'unsuccessful') {
      console.log(JSON.stringify([{success:false, results:[]}])); process.exit(0)
    }
    if (state.mode === 'malformed-columns') {
      emit([{name:null}]); process.exit(0)
    }
  }
  emit((state.schema[table] ?? []).map(name => ({name})))
} else if (sql.startsWith('ALTER TABLE ')) {
  const [, t, c] = sql.match(/^ALTER TABLE (\\w+) ADD COLUMN (\\w+)/)
  if (state.mode !== 'unverified-mutation') state.schema[t].push(c)
  save()
} else if (sql.startsWith('SELECT name FROM d1_migrations')) {
  emit([{name:'20260905_add_username.sql'}])
}
`
function exercise(mode, change = () => {}, config = 'otya-id-db') {
  const cwd = mkdtempSync(join(tmpdir(), 'oid-repair-test-'))
  try {
    const bin = join(cwd, 'bin')
    mkdirSync(bin)
    const stateFile = join(cwd, 'state.json')
    const schema = structuredClone(goodSchema)
    change(schema)
    writeFileSync(stateFile, JSON.stringify({mode, schema, calls: []}))
    writeFileSync(join(cwd, 'wrangler.toml'), 'database_name = "' + config + '"\n')
    writeFileSync(join(bin, 'npx'), fakeNpx, {mode: 0o755})
    writeFileSync(join(bin, 'sleep'), '#!/usr/bin/env bash\nexit 0\n', {mode: 0o755})
    const result = spawnSync('bash', [repair], {
      cwd, encoding: 'utf8', timeout: 90_000,
      env: {...process.env, PATH: bin + ':' + process.env.PATH, OTYA_AUTH_DB_NAME: 'otya-id-db', REPAIR_STATE: stateFile}
    })
    assert.ifError(result.error)
    return {...result, calls: JSON.parse(readFileSync(stateFile, 'utf8')).calls}
  } finally {
    rmSync(cwd, {recursive: true, force: true})
  }
}
const reads = r => r.calls.filter(sql => sql.startsWith('PRAGMA '))
const alters = r => r.calls.filter(sql => sql.startsWith('ALTER TABLE '))
test('compatible schema needs exactly one verified column read per table, no ALTER', () => {
  const r = exercise('healthy')
  assert.equal(r.status, 0, r.stderr)
  assert.equal(reads(r).length, 5)
  assert.deepEqual(alters(r), [])
  assert.match(r.stdout, /Remote OTYA auth schema is compatible/)
})
test('a transient JSON error is retried as a read, never mistaken for a missing column', () => {
  const r = exercise('transient')
  assert.equal(r.status, 0, r.stderr)
  assert.equal(reads(r).filter(s => s === 'PRAGMA table_info(users)').length, 2)
  assert.deepEqual(alters(r), [])
})
for (const mode of ['error-object', 'failed-command', 'unsuccessful', 'malformed-columns']) {
  test('unproven schema fails closed without additive changes: ' + mode, () => {
    const r = exercise(mode)
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /Unable to prove schema of users/)
    assert.deepEqual(alters(r), [])
    assert.ok(!r.calls.some(sql => sql.startsWith('INSERT OR IGNORE INTO d1_migrations')))
  })
}
test('a genuinely missing optional column is added once, then its presence verified', () => {
  const r = exercise('healthy', schema => { schema.users = schema.users.filter(c => c !== 'google_id') })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(alters(r), ['ALTER TABLE users ADD COLUMN google_id TEXT'])
  assert.equal(reads(r).filter(s => s === 'PRAGMA table_info(users)').length, 2)
})
test('an unverified write stops deployment without retrying that ALTER', () => {
  const r = exercise('unverified-mutation', schema => { schema.users = schema.users.filter(c => c !== 'google_id') })
  assert.notEqual(r.status, 0)
  assert.deepEqual(alters(r), ['ALTER TABLE users ADD COLUMN google_id TEXT'])
  assert.match(r.stderr, /was not verified/)
})
test('a missing core identity column cannot be repaired automatically', () => {
  const r = exercise('healthy', schema => {schema.users = schema.users.filter(c => c !== 'email')})
  assert.notEqual(r.status, 0)
  assert.deepEqual(alters(r), [])
  assert.match(r.stderr, /refusing destructive repair/)
})
test('different configured database is rejected before running remote commands', () => {
  const r = exercise('healthy', undefined, 'wrong-db')
  assert.notEqual(r.status, 0)
  assert.deepEqual(r.calls, [])
})
