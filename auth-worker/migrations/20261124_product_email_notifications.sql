-- Shared Otya email consent and queued product-update delivery.
-- Marketing is off by default. Account/security and Opoint membership notices
-- remain transactional and are not gated by this preference.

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
  ON consent_events(user_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS product_update_campaigns (
  id TEXT PRIMARY KEY,
  event_key TEXT NOT NULL UNIQUE,
  product_code TEXT NOT NULL CHECK (product_code IN ('OMY_PLAY')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  cta_url TEXT NOT NULL,
  cta_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED', 'SENT', 'PARTIAL')),
  cursor_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_product_update_campaigns_status
  ON product_update_campaigns(status, created_at);

CREATE TABLE IF NOT EXISTS product_update_deliveries (
  campaign_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SENT', 'FAILED', 'DEAD', 'SKIPPED')),
  email_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (campaign_id, user_id),
  FOREIGN KEY (campaign_id) REFERENCES product_update_campaigns(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_product_update_deliveries_retry
  ON product_update_deliveries(campaign_id, status, updated_at);
