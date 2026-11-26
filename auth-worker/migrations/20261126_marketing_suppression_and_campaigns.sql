-- Omy optional product-update email support.
-- Account marketing consent is default-off; sends must honor consent and suppression.

CREATE TABLE IF NOT EXISTS marketing_suppressions (
  user_id TEXT PRIMARY KEY,
  reason TEXT NOT NULL CHECK (reason IN (
    'PREFERENCE_DISABLED',
    'USER_UNSUBSCRIBED',
    'PROVIDER_BOUNCE',
    'PROVIDER_COMPLAINT',
    'ADMIN_SUPPRESSION'
  )),
  source TEXT NOT NULL CHECK (source IN ('ACCOUNT_PREFERENCE','ONE_CLICK','PROVIDER','ADMIN')),
  campaign_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_marketing_suppressions_reason_updated
  ON marketing_suppressions(reason, updated_at DESC);

CREATE TABLE IF NOT EXISTS product_update_campaigns (
  id TEXT PRIMARY KEY,
  event_key TEXT NOT NULL UNIQUE,
  product_code TEXT NOT NULL CHECK (product_code IN ('OMY_PLAY')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  cta_url TEXT NOT NULL,
  cta_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED','SENT','PARTIAL')),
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
    CHECK (status IN ('PENDING','PROCESSING','SENT','FAILED','DEAD','SKIPPED')),
  email_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  available_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  lease_until TEXT,
  last_error TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (campaign_id, user_id),
  FOREIGN KEY (campaign_id) REFERENCES product_update_campaigns(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_product_update_deliveries_due
  ON product_update_deliveries(campaign_id, status, available_at, created_at);
