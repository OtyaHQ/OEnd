-- Dedicated connector database. Opoint remains the authoritative business ledger.
CREATE TABLE IF NOT EXISTS connector_operations (
  id BIGSERIAL PRIMARY KEY,
  reference_id VARCHAR(96) NOT NULL UNIQUE,
  operation_kind VARCHAR(24) NOT NULL CHECK (operation_kind IN ('collection', 'disbursement', 'sms')),
  provider VARCHAR(32) NOT NULL,
  currency CHAR(3),
  amount_ugx BIGINT,
  request_hash CHAR(64) NOT NULL,
  encrypted_payload JSONB NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'accepted'
    CHECK (status IN ('accepted', 'queued', 'submitted', 'pending', 'succeeded', 'failed', 'unknown', 'blocked')),
  provider_reference VARCHAR(160),
  error_code VARCHAR(96),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  CHECK (
    (operation_kind = 'sms' AND amount_ugx IS NULL AND currency IS NULL)
    OR (operation_kind <> 'sms' AND amount_ugx > 0 AND currency = 'UGX')
  )
);

CREATE INDEX IF NOT EXISTS connector_operations_status_idx
  ON connector_operations (status, updated_at);

CREATE TABLE IF NOT EXISTS connector_outbox (
  id BIGSERIAL PRIMARY KEY,
  event_type VARCHAR(64) NOT NULL,
  aggregate_id BIGINT NOT NULL,
  payload JSONB NOT NULL,
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  dispatched_at TIMESTAMPTZ,
  locked_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error_code VARCHAR(96),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS connector_outbox_pending_idx
  ON connector_outbox (available_at, id) WHERE dispatched_at IS NULL;

CREATE TABLE IF NOT EXISTS connector_webhook_events (
  id BIGSERIAL PRIMARY KEY,
  provider VARCHAR(32) NOT NULL,
  provider_event_id VARCHAR(180),
  reference_id VARCHAR(96),
  payload_sha256 CHAR(64) NOT NULL,
  encrypted_payload JSONB NOT NULL,
  authentication_mode VARCHAR(24) NOT NULL,
  processing_status VARCHAR(32) NOT NULL DEFAULT 'received',
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  UNIQUE (provider, payload_sha256)
);

CREATE INDEX IF NOT EXISTS connector_webhook_reference_idx
  ON connector_webhook_events (provider, reference_id);

CREATE TABLE IF NOT EXISTS connector_internal_nonces (
  nonce VARCHAR(128) PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS connector_internal_nonces_expiry_idx
  ON connector_internal_nonces (expires_at);

CREATE TABLE IF NOT EXISTS connector_audit_events (
  id BIGSERIAL PRIMARY KEY,
  correlation_id VARCHAR(96),
  reference_id VARCHAR(96),
  event_type VARCHAR(64) NOT NULL,
  outcome VARCHAR(32) NOT NULL,
  safe_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
