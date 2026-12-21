import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../migrations/20261118_email_login_challenges.sql', import.meta.url), 'utf8')
const source = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')

// Execute the exact SQL shipped by the Worker, not a copied approximation.
function productionSql(fragment) {
  const statement = source.split('\n').find(line => line.trim().startsWith('"') && line.includes(fragment))
  assert.ok(statement, `Missing production SQL: ${fragment}`)
  return JSON.parse(statement.trim().replace(/,$/, ''))
}
const consumeSql = productionSql("SET status='CONSUMED',consumed_at=")
const failedAttemptSql = productionSql("SET attempt_count=attempt_count+1,status=CASE")
const issueSql = productionSql("INSERT INTO email_login_challenges (user_id,challenge_id,")
const reserveFactorSql = productionSql("SET attempt_count=attempt_count+1 WHERE user_id=")
const lockFactorSql = productionSql("SET status='LOCKED' WHERE user_id=")

function createDatabase() {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY)')
  db.prepare('INSERT INTO users (id) VALUES (?)').run('user-1')
  db.exec(migration)
  return db
}

function issue(db, { challengeId = 'challenge-1', digest = 'a'.repeat(64), expiresAt = new Date(Date.now() + 600_000).toISOString() } = {}) {
  return db.prepare(issueSql).run('user-1', challengeId, 'person@example.com', digest, expiresAt, '-60 seconds')
}

test('the exact production schema creates a keyed-digest challenge table with no plaintext code column', () => {
  const db = createDatabase()
  try {
    const columns = db.prepare('PRAGMA table_info(email_login_challenges)').all().map(row => row.name)
    assert.deepEqual(columns, [
      'user_id', 'challenge_id', 'email_normalized', 'code_digest', 'attempt_count',
      'expires_at', 'status', 'created_at', 'consumed_at',
    ])
    assert.equal(columns.includes('code'), false)
    assert.equal(columns.includes('plaintext_code'), false)
  } finally {
    db.close()
  }
})

test('one email challenge can only be consumed once', () => {
  const db = createDatabase()
  try {
    const digest = 'a'.repeat(64)
    issue(db, { digest })
    const first = db.prepare(consumeSql).run('user-1', 'challenge-1', 'person@example.com', digest, 5)
    const second = db.prepare(consumeSql).run('user-1', 'challenge-1', 'person@example.com', digest, 5)
    assert.equal(first.changes, 1)
    assert.equal(second.changes, 0)
    assert.equal(db.prepare('SELECT status FROM email_login_challenges WHERE user_id=?').get('user-1').status, 'CONSUMED')
  } finally {
    db.close()
  }
})

test('wrong digest does not consume a challenge and increments the bounded attempt counter', () => {
  const db = createDatabase()
  try {
    issue(db)
    const wrong = 'b'.repeat(64)
    const result = db.prepare(consumeSql).run('user-1', 'challenge-1', 'person@example.com', wrong, 5)
    assert.equal(result.changes, 0)
    const attempts = db.prepare(failedAttemptSql).run(5, 'user-1', 'challenge-1', 5, wrong)
    assert.equal(attempts.changes, 1)
    const row = db.prepare('SELECT attempt_count,status FROM email_login_challenges WHERE user_id=?').get('user-1')
    assert.equal(row.attempt_count, 1)
    assert.equal(row.status, 'PENDING')
  } finally {
    db.close()
  }
})

test('expired challenge cannot be consumed', () => {
  const db = createDatabase()
  try {
    issue(db, { expiresAt: new Date(Date.now() - 60_000).toISOString() })
    const digest = 'a'.repeat(64)
    const result = db.prepare(consumeSql).run('user-1', 'challenge-1', 'person@example.com', digest, 5)
    assert.equal(result.changes, 0)
  } finally {
    db.close()
  }
})

test('a replacement email code supersedes the previous challenge', () => {
  const db = createDatabase()
  try {
    const oldDigest = 'a'.repeat(64)
    const newDigest = 'b'.repeat(64)
    issue(db, { challengeId: 'challenge-old', digest: oldDigest })
    db.exec("UPDATE email_login_challenges SET created_at=datetime('now','-61 seconds')")
    issue(db, { challengeId: 'challenge-new', digest: newDigest })
    assert.equal(db.prepare(consumeSql).run('user-1', 'challenge-old', 'person@example.com', oldDigest, 5).changes, 0)
    assert.equal(db.prepare(consumeSql).run('user-1', 'challenge-new', 'person@example.com', newDigest, 5).changes, 1)
  } finally {
    db.close()
  }
})

test('challenge locks after five incorrect attempts', () => {
  const db = createDatabase()
  try {
    issue(db)
    const wrong = 'b'.repeat(64)
    for (let attempt = 0; attempt < 5; attempt += 1) {
      db.prepare(failedAttemptSql).run(5, 'user-1', 'challenge-1', 5, wrong)
    }
    const row = db.prepare('SELECT attempt_count,status FROM email_login_challenges WHERE user_id=?').get('user-1')
    assert.equal(row.attempt_count, 5)
    assert.equal(row.status, 'LOCKED')
    const digest = 'a'.repeat(64)
    assert.equal(db.prepare(consumeSql).run('user-1', 'challenge-1', 'person@example.com', digest, 5).changes, 0)
  } finally {
    db.close()
  }
})

test('production source has the conditional consume and lock statements exercised above', () => {
  assert.match(source, /UPDATE email_login_challenges SET status='CONSUMED'[\s\S]*?status='PENDING'[\s\S]*?datetime\(expires_at\) > datetime\('now'\)/)
  assert.match(source, /status=CASE WHEN attempt_count\+1 >= \? THEN 'LOCKED' ELSE status END/)
})

test('duplicate email requests within one minute leave the existing code untouched', () => {
  const db = createDatabase()
  try {
    assert.equal(issue(db, { challengeId: 'first' }).changes, 1)
    assert.equal(issue(db, { challengeId: 'duplicate', digest: 'b'.repeat(64) }).changes, 0)
    const row = db.prepare('SELECT challenge_id,code_digest FROM email_login_challenges').get()
    assert.equal(row.challenge_id, 'first')
    assert.equal(row.code_digest, 'a'.repeat(64))
    db.exec("UPDATE email_login_challenges SET created_at=datetime('now','-61 seconds')")
    assert.equal(issue(db, { challengeId: 'resend' }).changes, 1)
  } finally { db.close() }
})

test('factor attempts are reserved atomically and a valid fifth attempt can still sign in', () => {
  const db = createDatabase()
  try {
    const digest = 'a'.repeat(64)
    issue(db, { digest })
    const args = ['user-1', 'challenge-1', 'person@example.com', digest]
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal(db.prepare(reserveFactorSql).run(...args, 5).changes, 1)
    }
    assert.equal(db.prepare(reserveFactorSql).run(...args, 5).changes, 0)
    assert.equal(db.prepare(consumeSql).run(...args, 5).changes, 0)
    assert.equal(db.prepare(consumeSql).run(...args, 6).changes, 1)
    assert.equal(db.prepare(consumeSql).run(...args, 6).changes, 0)
  } finally { db.close() }
})

test('failed final factor locks the original challenge; a stale request cannot lock a resend', () => {
  const db = createDatabase()
  try {
    issue(db)
    const args = ['user-1', 'challenge-1', 'person@example.com', 'a'.repeat(64)]
    for (let attempt = 0; attempt < 5; attempt++) db.prepare(reserveFactorSql).run(...args, 5)
    assert.equal(db.prepare(lockFactorSql).run('user-1', 'challenge-1', 5).changes, 1)
    assert.equal(db.prepare(consumeSql).run(...args, 6).changes, 0)
    db.exec("UPDATE email_login_challenges SET created_at=datetime('now','-61 seconds')")
    assert.equal(issue(db, { challengeId: 'replacement' }).changes, 1)
    assert.equal(db.prepare(lockFactorSql).run('user-1', 'challenge-1', 5).changes, 0)
    assert.equal(db.prepare('SELECT status FROM email_login_challenges').get().status, 'PENDING')
  } finally { db.close() }
})
