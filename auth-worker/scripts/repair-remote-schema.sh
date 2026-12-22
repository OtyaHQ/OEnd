#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${OTYA_AUTH_DB_NAME:-otya-id-db}"

CONFIG_DB_NAME="$(sed -n 's/^[[:space:]]*database_name[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' wrangler.toml | head -n 1)"
if [[ -z "$CONFIG_DB_NAME" || "$CONFIG_DB_NAME" != "$DB_NAME" ]]; then
  echo "Refusing to repair requested database: Wrangler config resolves to '$CONFIG_DB_NAME'." >&2
  exit 1
fi

run_sql() {
  npx wrangler d1 execute "$DB_NAME" --remote --command "$1" >/dev/null
}

# Wrangler can return a JSON error object or fail transiently. A failed read
# is not proof that a column is absent. Retry bounded, read-only inspections;
# never retry a schema mutation whose outcome is unknown.
read_query_results() {
  local sql="$1"
  local raw rows attempt
  for attempt in 1 2 3; do
    if raw=$(npx wrangler d1 execute "$DB_NAME" --remote --json --command "$sql") &&
       rows=$(jq -ce '
         if type == "array" and length == 1 then
           .[0] | if .success == true and (.results | type == "array")
                   then .results else error("unsuccessful D1 read") end
         else error("unexpected D1 read envelope") end
       ' <<< "$raw" 2>/dev/null); then
      printf '%s\n' "$rows"
      return 0
    fi
    echo "Read-only D1 inspection failed (attempt $attempt/3); no schema mutation authorized by this response." >&2
    if [[ "$attempt" != 3 ]]; then sleep "$attempt"; fi
  done
  return 1
}

# Cache one confirmed schema snapshot per table rather than making a remote
# request for each column. Refresh after every actual additive change.
declare -A SCHEMA_COLUMNS=()
load_columns() {
  local table="$1"
  local rows names
  if [[ -n "${SCHEMA_COLUMNS[$table]:-}" ]]; then return 0; fi
  if ! rows=$(read_query_results "PRAGMA table_info($table)") ||
     ! names=$(jq -er '
       if length > 0 and all(.[]; (.name | type == "string" and length > 0))
       then .[].name else error("invalid table metadata") end
     ' <<< "$rows" 2>/dev/null); then
    echo "Unable to prove schema of $table; refusing schema repair." >&2
    exit 1
  fi
  SCHEMA_COLUMNS["$table"]="$names"
}

has_column() {
  local table="$1"
  local column="$2"
  load_columns "$table"
  grep -Fxq -- "$column" <<< "${SCHEMA_COLUMNS[$table]}"
}

ensure_column() {
  local table="$1"
  local column="$2"
  local definition="$3"
  if ! has_column "$table" "$column"; then
    echo "Adding missing $table.$column"
    run_sql "ALTER TABLE $table ADD COLUMN $column $definition"
    unset "SCHEMA_COLUMNS[$table]"
    has_column "$table" "$column" || {
      echo "Additive repair of $table.$column was not verified; refusing further changes." >&2
      exit 1
    }
  fi
}

# Create only when absent. Existing production data is preserved.
run_sql "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, otya_id TEXT, email TEXT UNIQUE, password_hash TEXT, google_id TEXT UNIQUE, name TEXT, avatar_url TEXT, is_verified INTEGER DEFAULT 0, phone_number TEXT, phone_verified_at TEXT, phone_verification_method TEXT, recovery_email TEXT, recovery_email_verified_at TEXT, country_code TEXT, locale TEXT, timezone TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')))"

# A production identity table without these two core columns is not safely
# repairable automatically. Fail closed rather than mutate account identity.
has_column users id || { echo 'users.id is missing; refusing destructive repair' >&2; exit 1; }
has_column users email || { echo 'users.email is missing; refusing destructive repair' >&2; exit 1; }

ensure_column users otya_id "TEXT"
ensure_column users username "TEXT"
ensure_column users username_changed_at "TEXT"
ensure_column users password_hash "TEXT"
ensure_column users google_id "TEXT"
ensure_column users name "TEXT"
ensure_column users avatar_url "TEXT"
ensure_column users is_verified "INTEGER DEFAULT 0"
ensure_column users phone_number "TEXT"
ensure_column users phone_verified_at "TEXT"
ensure_column users phone_verification_method "TEXT"
ensure_column users recovery_email "TEXT"
ensure_column users recovery_email_verified_at "TEXT"
ensure_column users country_code "TEXT"
ensure_column users locale "TEXT"
ensure_column users timezone "TEXT"
ensure_column users created_at "TEXT"
ensure_column users updated_at "TEXT"

run_sql "CREATE TABLE IF NOT EXISTS user_products (user_id TEXT NOT NULL, product_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', first_seen_at TEXT DEFAULT (datetime('now')), last_seen_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (user_id, product_id), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)"
ensure_column user_products user_id "TEXT"
ensure_column user_products product_id "TEXT"
ensure_column user_products status "TEXT DEFAULT 'active'"
ensure_column user_products first_seen_at "TEXT"
ensure_column user_products last_seen_at "TEXT"

run_sql "CREATE TABLE IF NOT EXISTS linked_identities (user_id TEXT NOT NULL, provider TEXT NOT NULL, provider_subject TEXT NOT NULL, provider_username TEXT, provider_email TEXT, linked_at TEXT DEFAULT (datetime('now')), last_used_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (provider, provider_subject), UNIQUE (user_id, provider), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)"
ensure_column linked_identities user_id "TEXT"
ensure_column linked_identities provider "TEXT"
ensure_column linked_identities provider_subject "TEXT"
ensure_column linked_identities provider_username "TEXT"
ensure_column linked_identities provider_email "TEXT"
ensure_column linked_identities linked_at "TEXT"
ensure_column linked_identities last_used_at "TEXT"

# Durable identity security evidence. The ledger is deliberately narrow: it
# stores event/outcome metadata and request correlation only, never credentials,
# OTPs, request bodies or raw IP addresses.
run_sql "CREATE TABLE IF NOT EXISTS auth_security_events (id INTEGER PRIMARY KEY AUTOINCREMENT, event_type TEXT NOT NULL, user_id TEXT, status TEXT NOT NULL, http_status INTEGER NOT NULL, request_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))"
ensure_column auth_security_events event_type "TEXT"
ensure_column auth_security_events user_id "TEXT"
ensure_column auth_security_events status "TEXT"
ensure_column auth_security_events http_status "INTEGER"
ensure_column auth_security_events request_id "TEXT"
ensure_column auth_security_events created_at "TEXT"

# Indexes are idempotent. If preserved data violates a uniqueness invariant,
# deployment fails here so the problem is visible instead of becoming a 503.
run_sql "CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)"
run_sql "CREATE INDEX IF NOT EXISTS idx_users_google ON users(google_id)"
run_sql "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_otya_id ON users(otya_id) WHERE otya_id IS NOT NULL"
run_sql "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_ci ON users(lower(username)) WHERE username IS NOT NULL"
run_sql "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone_number) WHERE phone_number IS NOT NULL"
run_sql "CREATE INDEX IF NOT EXISTS idx_user_products_product ON user_products(product_id, last_seen_at DESC)"
run_sql "CREATE INDEX IF NOT EXISTS idx_linked_identities_user ON linked_identities(user_id, provider)"
run_sql "CREATE INDEX IF NOT EXISTS idx_auth_security_events_created ON auth_security_events(created_at DESC)"
run_sql "CREATE INDEX IF NOT EXISTS idx_auth_security_events_user_created ON auth_security_events(user_id, created_at DESC) WHERE user_id IS NOT NULL"

# Resend delivery events are OID-owned and contain only provider event metadata.
# They are intentionally separate from account identity columns and user data.
run_sql "CREATE TABLE IF NOT EXISTS resend_webhook_events (svix_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, email_id TEXT, message_id TEXT, event_created_at TEXT, received_at TEXT NOT NULL DEFAULT (datetime('now')))"
run_sql "CREATE INDEX IF NOT EXISTS idx_resend_webhook_events_type_received ON resend_webhook_events(event_type, received_at DESC)"

# Atomic OTP quotas use HMAC bucket keys only; scheduled OID cleanup removes
# expired windows. This is schema-only and does not touch preserved user data.
run_sql "CREATE TABLE IF NOT EXISTS auth_otp_rate_limits (bucket_key TEXT PRIMARY KEY, window_started_at INTEGER NOT NULL, request_count INTEGER NOT NULL CHECK (request_count > 0), updated_at TEXT NOT NULL DEFAULT (datetime('now')))"
run_sql "CREATE INDEX IF NOT EXISTS idx_auth_otp_rate_limits_window ON auth_otp_rate_limits(window_started_at)"

# OTP challenge storage uses only a purpose-bound HMAC digest.
run_sql "CREATE TABLE IF NOT EXISTS email_login_challenges (user_id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL UNIQUE, email_normalized TEXT NOT NULL, code_digest TEXT NOT NULL CHECK (length(code_digest) = 64 AND code_digest NOT GLOB '*[^0-9a-f]*'), attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5), expires_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONSUMED','LOCKED','FAILED','EXPIRED')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, consumed_at TEXT, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)"
run_sql "CREATE INDEX IF NOT EXISTS idx_email_login_challenges_expiry ON email_login_challenges(status, expires_at)"

run_sql "CREATE TABLE IF NOT EXISTS account_email_otp_challenges (   user_id TEXT NOT NULL,   purpose TEXT NOT NULL CHECK (purpose IN ('verify-email','password-reset')),   code_digest TEXT NOT NULL CHECK (length(code_digest) = 64 AND code_digest NOT GLOB '*[^0-9a-f]*'),   expires_at INTEGER NOT NULL,   PRIMARY KEY (user_id, purpose),   FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE );"
run_sql "CREATE INDEX IF NOT EXISTS idx_account_email_otp_expiry ON account_email_otp_challenges(expires_at);"

# The original username migration is already fully materialized by the
# schema repair above. Reconcile Wrangler's ledger only after verifying both
# columns and the case-insensitive unique index exist. This prevents a later
# migrations apply from repeating non-idempotent ALTER TABLE statements.
# Wrangler tracks applied migrations in this standard metadata table.
# Create it if this is the first migration run; leave any existing ledger intact.
run_sql "CREATE TABLE IF NOT EXISTS d1_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
)"

has_column d1_migrations name || {
  echo 'D1 migration ledger is incompatible; refusing to reconcile migration history.' >&2
  exit 1
}

run_sql "INSERT OR IGNORE INTO d1_migrations(name)
SELECT '20260905_add_username.sql'
WHERE EXISTS (SELECT 1 FROM pragma_table_info('users') WHERE name = 'username')
  AND EXISTS (SELECT 1 FROM pragma_table_info('users') WHERE name = 'username_changed_at')
  AND EXISTS (
    SELECT 1 FROM sqlite_master
    WHERE type = 'index' AND name = 'idx_users_username_ci'
  )"

read_query_results "SELECT name FROM d1_migrations WHERE name = '20260905_add_username.sql'" \
  | jq -e 'any(.name == "20260905_add_username.sql")' >/dev/null

echo 'Remote OTYA auth schema is compatible.'
