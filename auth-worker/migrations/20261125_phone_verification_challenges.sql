-- Short-lived SMS phone-verification challenges for OID.
-- Store only an HMAC digest, never the plaintext A1234 code.
CREATE TABLE IF NOT EXISTS auth_otp_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_auth_otp_rate_limits_window
  ON auth_otp_rate_limits(window_started_at);

CREATE TABLE IF NOT EXISTS phone_verification_challenges (
  user_id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL UNIQUE,
  phone_number TEXT NOT NULL,
  code_digest TEXT NOT NULL
    CHECK (length(code_digest) = 76 AND code_digest GLOB 'hmac-sha256:*'),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','CONSUMED','LOCKED','FAILED','EXPIRED')),
  provider_status TEXT NOT NULL DEFAULT 'NOT_SENT'
    CHECK (provider_status IN ('NOT_SENT','ACCEPTED','UNKNOWN','FAILED','DISABLED')),
  provider_tracking_code TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (delivery_status IN ('PENDING','DELIVERED','FAILED','UNKNOWN')),
  delivery_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  consumed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_phone_verification_expiry
  ON phone_verification_challenges(status, expires_at);
CREATE TABLE IF NOT EXISTS egosms_delivery_receipts (
  tracking_code TEXT PRIMARY KEY,
  recipient_digest TEXT NOT NULL
    CHECK (length(recipient_digest) = 76 AND recipient_digest GLOB 'hmac-sha256:*'),
  provider_status TEXT NOT NULL
    CHECK (provider_status IN ('DELIVERED','FAILED','UNKNOWN')),
  provider_delivery_at TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_egosms_delivery_receipts_received
  ON egosms_delivery_receipts(received_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone
  ON users(phone_number) WHERE phone_number IS NOT NULL;
