CREATE TABLE IF NOT EXISTS mcp_request_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('development', 'production')),
  protocol_version TEXT NOT NULL,
  rpc_method TEXT NOT NULL,
  tool_name TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('completed', 'rejected')),
  http_status INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_mcp_request_audit_created
  ON mcp_request_audit(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mcp_request_audit_client
  ON mcp_request_audit(client_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mcp_request_audit_request
  ON mcp_request_audit(request_id);
