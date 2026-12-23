-- Review-only additive schema. Do not execute against production until the
-- verified alias challenge API, recovery and account deletion paths are tested.
-- Existing users.phone_number remains the legacy primary number.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS oid_phone_alias_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone_e164 TEXT NOT NULL CHECK (length(phone_e164)=13 AND substr(phone_e164,1,4)='+256' AND substr(phone_e164,5) NOT GLOB '*[^0-9]*'),
  code_digest TEXT NOT NULL CHECK (length(code_digest) = 76 AND substr(code_digest,1,12)='hmac-sha256:' AND substr(code_digest,13) NOT GLOB '*[^0-9a-f]*'),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONSUMED','ATTACHED','CANCELLED','EXPIRED','LOCKED')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL CHECK (datetime(expires_at) IS NOT NULL AND datetime(expires_at)>datetime(created_at)),
  consumed_at TEXT,
  CHECK ((status IN ('CONSUMED','ATTACHED') AND consumed_at IS NOT NULL AND datetime(consumed_at)>=datetime(created_at) AND datetime(consumed_at)<=datetime(expires_at))
    OR (status NOT IN ('CONSUMED','ATTACHED') AND consumed_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_oid_phone_alias_one_pending
ON oid_phone_alias_challenges(user_id) WHERE status='PENDING';

CREATE TABLE IF NOT EXISTS oid_verified_phone_aliases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone_e164 TEXT NOT NULL UNIQUE CHECK (length(phone_e164)=13 AND substr(phone_e164,1,4)='+256' AND substr(phone_e164,5) NOT GLOB '*[^0-9]*'),
  proof_id TEXT NOT NULL UNIQUE,
  verified_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP CHECK (datetime(verified_at) IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_oid_phone_alias_user ON oid_verified_phone_aliases(user_id, verified_at);

-- No alias can be attached to an account without an independent consumed
-- challenge for exactly that account and number. Proof is retained separately
-- from the short-lived challenge; no secret or raw code is copied.
CREATE TRIGGER IF NOT EXISTS oid_phone_alias_insert_guard
BEFORE INSERT ON oid_verified_phone_aliases
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM oid_phone_alias_challenges c JOIN users u ON u.id=c.user_id
    WHERE c.id=NEW.proof_id AND c.user_id=NEW.user_id AND c.phone_e164=NEW.phone_e164
      AND c.status='CONSUMED' AND datetime(c.expires_at)>=CURRENT_TIMESTAMP
      AND datetime(c.consumed_at)<=CURRENT_TIMESTAMP
      AND datetime(NEW.verified_at)>=datetime(c.consumed_at)
      AND u.phone_number IS NOT NULL AND u.phone_verified_at IS NOT NULL
  ) THEN RAISE(ABORT,'ALIAS_REQUIRES_VERIFIED_OWNERSHIP') END;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM users WHERE phone_number=NEW.phone_e164)
    THEN RAISE(ABORT,'PHONE_ALREADY_PRIMARY') END;
END;

CREATE TRIGGER IF NOT EXISTS oid_phone_alias_mark_proof_used
AFTER INSERT ON oid_verified_phone_aliases
BEGIN
  UPDATE oid_phone_alias_challenges SET status='ATTACHED' WHERE id=NEW.proof_id AND status='CONSUMED';
END;

CREATE TRIGGER IF NOT EXISTS oid_phone_alias_challenge_transition_guard
BEFORE UPDATE ON oid_phone_alias_challenges
WHEN NEW.user_id IS NOT OLD.user_id OR NEW.phone_e164 IS NOT OLD.phone_e164
  OR NEW.code_digest IS NOT OLD.code_digest OR NEW.created_at IS NOT OLD.created_at
  OR NEW.expires_at IS NOT OLD.expires_at OR NEW.id IS NOT OLD.id
  OR OLD.status IN ('ATTACHED','CANCELLED','EXPIRED','LOCKED')
  OR (OLD.status='CONSUMED' AND (NEW.status<>'ATTACHED' OR NEW.consumed_at IS NOT OLD.consumed_at))
  OR NEW.attempt_count<OLD.attempt_count
BEGIN SELECT RAISE(ABORT,'INVALID_ALIAS_CHALLENGE_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS oid_phone_alias_no_update
BEFORE UPDATE ON oid_verified_phone_aliases
BEGIN SELECT RAISE(ABORT,'VERIFIED_ALIAS_IMMUTABLE'); END;

-- Primary and secondary numbers share one uniqueness boundary. An explicit,
-- reviewed recovery or number promotion must remove the conflicting alias first.
CREATE TRIGGER IF NOT EXISTS oid_primary_number_insert_alias_guard
BEFORE INSERT ON users WHEN NEW.phone_number IS NOT NULL
BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM oid_verified_phone_aliases WHERE phone_e164=NEW.phone_number)
    THEN RAISE(ABORT,'PHONE_ALREADY_ALIAS') END;
END;
CREATE TRIGGER IF NOT EXISTS oid_primary_number_update_alias_guard
BEFORE UPDATE OF phone_number ON users WHEN NEW.phone_number IS NOT NULL AND NEW.phone_number IS NOT OLD.phone_number
BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM oid_verified_phone_aliases WHERE phone_e164=NEW.phone_number)
    THEN RAISE(ABORT,'PHONE_ALREADY_ALIAS') END;
END;
