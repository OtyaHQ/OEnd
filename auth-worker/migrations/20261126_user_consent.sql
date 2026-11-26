-- Materialize the OID consent schema before product email features depend on it.
-- Marketing consent defaults to off. Essential account and security messages are separate.
-- Additive only: existing users and account records are not rewritten.

CREATE TABLE IF NOT EXISTS user_consents (
  user_id TEXT PRIMARY KEY,
  terms_accepted INTEGER NOT NULL DEFAULT 0,
  terms_version TEXT,
  terms_accepted_at TEXT,
  privacy_accepted INTEGER NOT NULL DEFAULT 0,
  privacy_version TEXT,
  privacy_accepted_at TEXT,
  marketing_consent INTEGER NOT NULL DEFAULT 0 CHECK (marketing_consent IN (0, 1)),
  marketing_updated_at TEXT,
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS consent_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  policy_type TEXT NOT NULL CHECK (policy_type IN ('terms', 'privacy', 'marketing')),
  policy_version TEXT,
  action TEXT NOT NULL CHECK (action IN ('accepted', 'declined', 'withdrawn')),
  source TEXT NOT NULL CHECK (source IN ('registration', 'account')),
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_consent_events_user_date
  ON consent_events (user_id, occurred_at DESC);
