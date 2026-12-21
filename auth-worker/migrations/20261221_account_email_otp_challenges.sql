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
