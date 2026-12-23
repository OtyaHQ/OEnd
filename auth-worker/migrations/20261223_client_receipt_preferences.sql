-- Forward-only, opt-in digital receipts. No historical receipt attribution.
CREATE TABLE IF NOT EXISTS client_receipt_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  phone_binding_digest TEXT,
  verification_version TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((enabled=0 AND phone_binding_digest IS NULL AND verification_version IS NULL) OR
    (enabled=1 AND phone_binding_digest IS NOT NULL AND length(phone_binding_digest)=64 AND phone_binding_digest NOT GLOB '*[^0-9a-f]*'
      AND verification_version IS NOT NULL))
);
