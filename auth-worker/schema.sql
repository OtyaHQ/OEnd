-- OTYA shared identity schema
-- One user identity is shared across OTYA products. Product-specific data stays
-- in each product service and is keyed by users.id.

CREATE TABLE IF NOT EXISTS users (
  id                         TEXT PRIMARY KEY,
  otya_id                    TEXT,
  username                   TEXT,
  username_changed_at        TEXT,
  email                      TEXT UNIQUE,
  password_hash              TEXT,
  google_id                  TEXT UNIQUE,
  name                       TEXT,
  avatar_url                 TEXT,
  is_verified                INTEGER DEFAULT 0,
  phone_number               TEXT,
  phone_verified_at          TEXT,
  phone_verification_method  TEXT,
  recovery_email             TEXT,
  recovery_email_verified_at TEXT,
  country_code               TEXT,
  locale                     TEXT,
  timezone                   TEXT,
  created_at                 TEXT DEFAULT (datetime('now')),
  updated_at                 TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_email  ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_google ON users(google_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_otya_id ON users(otya_id) WHERE otya_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_ci ON users(lower(username)) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone_number) WHERE phone_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_products (
  user_id       TEXT NOT NULL,
  product_id    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active',
  first_seen_at TEXT DEFAULT (datetime('now')),
  last_seen_at  TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, product_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_products_product
  ON user_products(product_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS linked_identities (
  user_id            TEXT NOT NULL,
  provider           TEXT NOT NULL,
  provider_subject   TEXT NOT NULL,
  provider_username  TEXT,
  provider_email     TEXT,
  linked_at          TEXT DEFAULT (datetime('now')),
  last_used_at       TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (provider, provider_subject),
  UNIQUE (user_id, provider),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_linked_identities_user ON linked_identities(user_id, provider);

-- HMAC-only, atomic OTP quota counters. Raw emails, user IDs and IPs are never stored.
CREATE TABLE IF NOT EXISTS auth_otp_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_auth_otp_rate_limits_window
  ON auth_otp_rate_limits(window_started_at);


-- Minimal Resend delivery metadata owned by OID. Never store recipients,
-- subjects, message bodies, attachments or complete webhook payloads.
CREATE TABLE IF NOT EXISTS resend_webhook_events (
  svix_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  email_id TEXT,
  message_id TEXT,
  event_created_at TEXT,
  received_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_resend_webhook_events_type_received
  ON resend_webhook_events(event_type, received_at DESC);


-- One-time email sign-in challenges. Only a keyed HMAC digest is persisted.
CREATE TABLE IF NOT EXISTS email_login_challenges (
  user_id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL UNIQUE,
  email_normalized TEXT NOT NULL,
  code_digest TEXT NOT NULL
    CHECK (length(code_digest) = 64 AND code_digest NOT GLOB '*[^0-9a-f]*'),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','CONSUMED','LOCKED','FAILED','EXPIRED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  consumed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_email_login_challenges_expiry
  ON email_login_challenges(status, expires_at);

-- Purpose-specific, atomic email challenges. Legacy KV codes are not accepted.
CREATE TABLE IF NOT EXISTS account_email_otp_challenges (
  user_id TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify-email','password-reset')),
  code_digest TEXT NOT NULL CHECK (length(code_digest) = 64 AND code_digest NOT GLOB '*[^0-9a-f]*'),
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, purpose),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_account_email_otp_expiry ON account_email_otp_challenges(expires_at);
