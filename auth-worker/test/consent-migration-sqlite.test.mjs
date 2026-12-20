import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const migration = readFileSync(
  new URL('../migrations/20261126_user_consent.sql', import.meta.url),
  'utf8',
)

test('OID consent migration applies to an existing users table without changing accounts', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE,
        created_at TEXT DEFAULT (datetime('now'))
      );
      INSERT INTO users (id, email) VALUES
        ('existing-1', 'one@example.test'),
        ('existing-2', 'two@example.test'),
        ('existing-3', 'three@example.test');
    `)

    const before = db.prepare(
      'SELECT id, email FROM users ORDER BY id',
    ).all()

    db.exec(migration)

    const after = db.prepare(
      'SELECT id, email FROM users ORDER BY id',
    ).all()
    assert.deepEqual(after, before, 'existing user rows must remain unchanged')

    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    ).all().map(row => row.name)
    assert.ok(tables.includes('user_consents'))
    assert.ok(tables.includes('consent_events'))

    const index = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?",
    ).get('idx_consent_events_user_date')
    assert.ok(index, 'consent event history index must exist')

    db.prepare('INSERT INTO user_consents (user_id) VALUES (?)').run('existing-1')
    const defaultConsent = db.prepare(
      'SELECT terms_accepted, privacy_accepted, marketing_consent FROM user_consents WHERE user_id = ?',
    ).get('existing-1')
    assert.deepEqual(
      { ...defaultConsent },
      { terms_accepted: 0, privacy_accepted: 0, marketing_consent: 0 },
      'new consent rows must default to no accepted policies and no marketing consent',
    )

    assert.throws(
      () => db.prepare('INSERT INTO user_consents (user_id, marketing_consent) VALUES (?, 2)').run('existing-2'),
      /CHECK constraint failed/,
    )
    assert.throws(
      () => db.prepare(
        "INSERT INTO consent_events (id, user_id, policy_type, action, source) VALUES ('bad-action', 'existing-1', 'terms', 'changed', 'account')",
      ).run(),
      /CHECK constraint failed/,
    )
    assert.throws(
      () => db.prepare(
        "INSERT INTO consent_events (id, user_id, policy_type, action, source) VALUES ('orphan', 'missing-user', 'terms', 'accepted', 'account')",
      ).run(),
      /FOREIGN KEY constraint failed/,
    )

    db.prepare(
      "INSERT INTO consent_events (id, user_id, policy_type, policy_version, action, source) VALUES (?, ?, 'terms', ?, 'accepted', 'registration')",
    ).run('event-1', 'existing-1', '2026-11-24')

    db.prepare('DELETE FROM users WHERE id = ?').run('existing-1')
    assert.equal(
      db.prepare('SELECT COUNT(*) AS count FROM user_consents WHERE user_id = ?').get('existing-1').count,
      0,
      'consent row must cascade with its user',
    )
    assert.equal(
      db.prepare('SELECT COUNT(*) AS count FROM consent_events WHERE user_id = ?').get('existing-1').count,
      0,
      'consent history must cascade with its user',
    )

    // Reapplying an additive IF NOT EXISTS migration must remain safe.
    assert.doesNotThrow(() => db.exec(migration))
  } finally {
    db.close()
  }
})
