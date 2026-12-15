-- OID-owned OAuth state for Otya Cloud Connector.
-- Additive tables only. Existing account/session rows are not rewritten.
-- OAuth tokens, refresh tokens, codes and transaction IDs are stored only as SHA-256 digests.

CREATE TABLE IF NOT EXISTS mcp_oauth_clients (
  client_id TEXT PRIMARY KEY,
  owner_user_id TEXT,
  client_name TEXT NOT NULL,
  redirect_uris_json TEXT NOT NULL,
  allowed_scopes_json TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('development')),
  registration_kind TEXT NOT NULL CHECK (registration_kind IN ('pre_registered', 'cimd')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_clients_owner
  ON mcp_oauth_clients(owner_user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS mcp_oauth_transactions (
  request_hash TEXT PRIMARY KEY CHECK (length(request_hash) = 64),
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  state TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  resource TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  FOREIGN KEY (client_id) REFERENCES mcp_oauth_clients(client_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_transactions_expiry
  ON mcp_oauth_transactions(expires_at, consumed_at);

CREATE TABLE IF NOT EXISTS mcp_oauth_grants (
  grant_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  resource TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  consented_at INTEGER NOT NULL,
  revoked_at INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES mcp_oauth_clients(client_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_grants_user
  ON mcp_oauth_grants(user_id, status, consented_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_grants_client
  ON mcp_oauth_grants(client_id, status);

CREATE TABLE IF NOT EXISTS mcp_oauth_codes (
  code_hash TEXT PRIMARY KEY CHECK (length(code_hash) = 64),
  grant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  resource TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  FOREIGN KEY (grant_id) REFERENCES mcp_oauth_grants(grant_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES mcp_oauth_clients(client_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_codes_expiry
  ON mcp_oauth_codes(expires_at, consumed_at);

CREATE TABLE IF NOT EXISTS mcp_oauth_tokens (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  token_type TEXT NOT NULL CHECK (token_type IN ('access', 'refresh')),
  token_family_id TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  resource TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('development')),
  scopes_json TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  replaced_by_hash TEXT,
  last_used_at INTEGER,
  FOREIGN KEY (grant_id) REFERENCES mcp_oauth_grants(grant_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES mcp_oauth_clients(client_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_tokens_family
  ON mcp_oauth_tokens(token_family_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_tokens_grant
  ON mcp_oauth_tokens(grant_id, token_type, expires_at);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_tokens_expiry
  ON mcp_oauth_tokens(expires_at, revoked_at);

CREATE TABLE IF NOT EXISTS mcp_oauth_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_events_user_date
  ON mcp_oauth_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_events_client_date
  ON mcp_oauth_events(client_id, created_at DESC);
