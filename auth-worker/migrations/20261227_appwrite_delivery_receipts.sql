-- Appwrite delivery evidence only; never marks an Otya financial record paid.
CREATE TABLE IF NOT EXISTS appwrite_delivery_receipts (
  delivery_id TEXT PRIMARY KEY NOT NULL,
  message_id TEXT NOT NULL,
  provider_status TEXT NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_appwrite_delivery_receipts_message
  ON appwrite_delivery_receipts(message_id, recorded_at);
