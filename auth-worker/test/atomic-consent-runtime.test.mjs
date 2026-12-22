import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
const source = readFileSync(new URL('../src/consent.ts', import.meta.url), 'utf8')
  .replace("import { verifyJwt } from './crypto'", "const verifyJwt = async token => token ? { sub: token } : null")
const { recordRegistrationConsent, handleConsentRoute, TERMS_VERSION, PRIVACY_VERSION } = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64'))
function fixture(t) {
  const db = new DatabaseSync(':memory:')
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY); INSERT INTO users VALUES ('a'), ('b');")
  db.exec(readFileSync(new URL('../migrations/20261126_user_consent.sql', import.meta.url), 'utf8'))
  t.after(() => db.close())
  const AUTH_DB = {
    prepare(sql) {
      const stmt = db.prepare(sql)
      const bind = (...args) => ({
        bind,
        run: async () => ({ meta: { changes: Number(stmt.run(...args).changes) } }),
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({ results: stmt.all(...args) }),
        execute: () => stmt.run(...args),
      })
      return bind()
    },
    async batch(statements) {
      db.exec('BEGIN')
      try { const out = statements.map(s => s.execute()); db.exec('COMMIT'); return out }
      catch (error) { db.exec('ROLLBACK'); throw error }
    },
  }
  const env = { AUTH_DB, AUTH_JWT_SECRET: 'test-only' }
  const call = (body, id='a') => handleConsentRoute(new Request('https://example.test/auth/consent', {
    method: body === undefined ? 'GET' : 'PATCH', headers: { Authorization: 'Bearer ' + id, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), env)
  return { db, env, call }
}

test('registration preference and all audit events roll back together when an event fails', async t => {
  const { db, env } = fixture(t)
  db.exec("CREATE TRIGGER fail_event BEFORE INSERT ON consent_events BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
  await assert.rejects(recordRegistrationConsent(env, 'a', false), /fixture failure/)
  assert.equal(db.prepare('SELECT * FROM user_consents').all().length, 0)
  assert.equal(db.prepare('SELECT * FROM consent_events').all().length, 0)
  db.exec('DROP TRIGGER fail_event')
  await recordRegistrationConsent(env, 'a', false)
  assert.equal(db.prepare('SELECT marketing_consent FROM user_consents').get().marketing_consent, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM consent_events').get().n, 3)
})

test('concurrent marketing updates record one transition; replays do not invent history', async t => {
  const { db, call } = fixture(t)
  const results = await Promise.all(Array.from({ length: 8 }, () => call({ marketing_consent: true })))
  assert.ok(results.every(r => r.status === 200))
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM consent_events WHERE policy_type='marketing'").get().n, 1)
  await call({ marketing_consent: false })
  await call({ marketing_consent: false })
  assert.deepEqual(db.prepare("SELECT action FROM consent_events ORDER BY rowid").all().map(r => r.action), ['accepted','withdrawn'])
  assert.equal((await (await call(undefined,'b')).json()).history.length, 0)
  assert.equal((await call({ terms_accepted: true, terms_version: 'old' })).status, 409)
  assert.equal((await call(null)).status, 400)
  const accepted = await call({ terms_accepted:true, terms_version:TERMS_VERSION, privacy_accepted:true, privacy_version:PRIVACY_VERSION })
  const data = await accepted.json()
  assert.equal(data.consent.terms_version, TERMS_VERSION)
  assert.equal(data.consent.privacy_version, PRIVACY_VERSION)
})

test('missing batch support fails closed on a write instead of falling back to partial changes', async t => {
  const { env, db } = fixture(t)
  delete env.AUTH_DB.batch
  await assert.rejects(recordRegistrationConsent(env,'a',false), /Atomic consent storage unavailable/)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM user_consents').get().n, 0)
})

test('repeated policy review is idempotent and does not overwrite preference or audit history', async t => {
  const { db, call } = fixture(t)
  await call({ marketing_consent: true })
  const input = { terms_accepted: true, terms_version: TERMS_VERSION, privacy_accepted: true, privacy_version: PRIVACY_VERSION }
  const responses = await Promise.all(Array.from({ length: 8 }, () => call(input)))
  assert.ok(responses.every(response => response.status === 200))
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM consent_events WHERE policy_type='terms'").get().n, 1)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM consent_events WHERE policy_type='privacy'").get().n, 1)
  assert.equal(db.prepare("SELECT marketing_consent FROM user_consents WHERE user_id='a'").get().marketing_consent, 1)
  db.exec("UPDATE user_consents SET terms_accepted_at='2026-01-01', privacy_accepted_at='2026-01-01' WHERE user_id='a'")
  await call(input)
  assert.deepEqual({ ...db.prepare("SELECT terms_accepted_at,privacy_accepted_at FROM user_consents WHERE user_id='a'").get() }, { terms_accepted_at: '2026-01-01', privacy_accepted_at: '2026-01-01' })
  assert.equal((await (await call(undefined, 'b')).json()).history.length, 0)
})
