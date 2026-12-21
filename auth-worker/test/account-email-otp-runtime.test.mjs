import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const source = readFileSync(new URL('../src/account-email-otp.ts', import.meta.url), 'utf8')
const { issueAccountEmailOtp, consumeAccountEmailOtp, cleanupAccountEmailOtps, accountEmailOtpText } = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64'))
function fixture(t) {
  const db = new DatabaseSync(':memory:')
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT); INSERT INTO users VALUES ('u1','a@example.test'), ('u2','b@example.test');")
  db.exec(readFileSync(new URL('../migrations/20261221_account_email_otp_challenges.sql', import.meta.url), 'utf8'))
  t.after(() => db.close())
  const env = { AUTH_JWT_SECRET: 'test-only-key'.repeat(4), AUTH_DB: { prepare(sql) {
    const stmt = db.prepare(sql)
    return { bind(...args) { return { run: async () => ({ meta: { changes: Number(stmt.run(...args).changes) } }), first: async () => stmt.get(...args) ?? null } } }
  } } }
  return { env, db }
}

test('only one simultaneous submission consumes a challenge; no raw email or code is persisted', async t => {
  const { env, db } = fixture(t)
  await issueAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', 'A1234')
  const record = db.prepare('SELECT * FROM account_email_otp_challenges').get()
  assert.match(record.code_digest, /^[a-f0-9]{64}$/)
  assert.doesNotMatch(JSON.stringify(record), /A1234|a@example\.test/)
  const results = await Promise.all(Array.from({ length: 12 }, () => consumeAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', 'A1234')))
  assert.equal(results.filter(Boolean).length, 1)
  assert.equal(await consumeAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', 'A1234'), false)
})

test('resend replaces old code and purpose, identity, email and expiry remain bound', async t => {
  const { env, db } = fixture(t)
  await issueAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', 'A1234')
  db.exec('UPDATE account_email_otp_challenges SET expires_at = expires_at - 61')
  assert.equal(await issueAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', 'B5678'), true)
  assert.equal(await consumeAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', 'A1234'), false)
  assert.equal(await consumeAccountEmailOtp(env, 'password-reset', 'u1', 'a@example.test', 'B5678'), false)
  assert.equal(await consumeAccountEmailOtp(env, 'verify-email', 'u2', 'b@example.test', 'B5678'), false)
  db.exec("UPDATE users SET email='new@example.test' WHERE id='u1'")
  assert.equal(await consumeAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', 'B5678'), false)
  assert.equal(await consumeAccountEmailOtp(env, 'verify-email', 'u1', 'new@example.test', 'B5678'), false)
  await issueAccountEmailOtp(env, 'password-reset', 'u1', 'new@example.test', 'C9999')
  db.exec('UPDATE account_email_otp_challenges SET expires_at=0')
  assert.equal(await consumeAccountEmailOtp(env, 'password-reset', 'u1', 'new@example.test', 'C9999'), false)
  await cleanupAccountEmailOtps(env)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM account_email_otp_challenges').get().n, 0)
})

test('verification, registration and recovery copy use one TTL and anti-phishing instructions', () => {
  for (const purpose of ['verify-email','password-reset']) {
    const text = accountEmailOtpText(purpose, 'A1234', 'Peter')
    assert.match(text, /expires in 10 minutes and can be used once/)
    assert.match(text, /Never share this code/)
    assert.match(text, /https:\/\/space\.otya\.site/)
    assert.match(text, /Only the newest verification code will work/)
    assert.match(text, /\nA1234\n/)
  }
})

test('concurrent registration and resend requests admit just one verification send', async t => {
  const { env, db } = fixture(t)
  const codes = Array.from({ length: 12 }, (_, index) => 'A' + String(index).padStart(4, '0'))
  const accepted = await Promise.all(codes.map(code => issueAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', code)))
  assert.equal(accepted.filter(Boolean).length, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM account_email_otp_challenges').get().n, 1)
  const winningCode = codes[accepted.indexOf(true)]
  assert.equal(await issueAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', 'B9999'), false)
  assert.equal(await consumeAccountEmailOtp(env, 'verify-email', 'u1', 'a@example.test', winningCode), true)
  // Different purposes remain independent.
  assert.equal(await issueAccountEmailOtp(env, 'password-reset', 'u1', 'a@example.test', 'C1234'), true)
  assert.equal(await issueAccountEmailOtp(env, 'password-reset', 'u1', 'a@example.test', 'C4321'), false)
})
