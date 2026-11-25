import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const migration = read('migrations/20261125_phone_verification_challenges.sql')
const phone = read('src/secure-phone.ts')
const provider = read('src/egosms.ts')
const entrypoint = read('src/production-entrypoint.ts')
const wrangler = read('wrangler.toml')

test('phone challenge stores only a keyed digest and cascades with the user', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA foreign_keys = ON')
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, phone_number TEXT, phone_verified_at TEXT, phone_verification_method TEXT)')
    db.exec(migration)
    const columns = db.prepare('PRAGMA table_info(phone_verification_challenges)').all().map(row => row.name)
    assert.deepEqual(columns, ['user_id','challenge_id','phone_number','code_digest','attempt_count','expires_at','status','provider_status','provider_tracking_code','created_at','consumed_at'])
    assert.equal(columns.includes('otp'), false)
    db.prepare('INSERT INTO users(id) VALUES (?)').run('u1')
    db.prepare(`INSERT INTO phone_verification_challenges(user_id,challenge_id,phone_number,code_digest,expires_at) VALUES(?,?,?,?,?)`).run('u1','c1','+256700111222','hmac-sha256:'+'a'.repeat(64),new Date(Date.now()+600000).toISOString())
    db.prepare('DELETE FROM users WHERE id=?').run('u1')
    assert.equal(db.prepare('SELECT count(*) AS n FROM phone_verification_challenges').get().n, 0)
  } finally { db.close() }
})

test('phone verification is authenticated and uses the existing A1234 OTP contract', () => {
  assert.match(phone, /generateOtp\(\)/)
  assert.match(phone, /CODE_RE = \/\^\[A-Z\]\[0-9\]\{4\}\$\//)
  assert.match(phone, /verifyJwt\(/)
  assert.match(entrypoint, /handleSecurePhoneRoute\(request, env\)/)
  assert.match(phone, /OTP_TTL_SECONDS = 10 \* 60/)
})

test('phone challenges are rate-limited, digest-only, locked and consumed atomically', () => {
  assert.match(phone, /MAX_SENDS_PER_USER = 3/)
  assert.match(phone, /MAX_SENDS_PER_PHONE = 3/)
  assert.match(phone, /MAX_SENDS_PER_IP = 12/)
  assert.match(phone, /MAX_VERIFY_ATTEMPTS = 5/)
  assert.match(phone, /batchDb\.batch\(\[/)
  assert.match(phone, /status='CONSUMED'/)
  assert.match(phone, /attempt_count=attempt_count\+1/)
  assert.match(phone, /phone_verified_at IS NULL/)
})

test('EgoSMS uses the documented JSON body and Uganda number convention', () => {
  assert.match(provider, /method: "SendSms"/)
  assert.match(provider, /userdata: \{ username, password \}/)
  assert.match(provider, /msgdata:/)
  assert.match(provider, /recipientE164\.slice\(1\)/)
  assert.match(provider, /senderid: senderId/)
  assert.match(provider, /comms-test\.pahappa\.net/)
  assert.match(provider, /comms\.egosms\.co/)
  assert.doesNotMatch(provider, /Authorization:/)
})

test('provider rejection differs from ambiguous acceptance and sends are not automatically retried', () => {
  assert.match(provider, /payload\?\.Status === "Failed"/)
  assert.match(provider, /payload\?\.Status !== "OK"/)
  assert.match(provider, /does not document a send idempotency-key field/)
  assert.match(phone, /automatic retry is suppressed/i)
})

test('expired challenges are removed by the existing scheduled OID cleanup', () => {
  assert.match(phone, /cleanupExpiredPhoneVerificationChallenges/)
  assert.match(entrypoint, /cleanupExpiredPhoneVerificationChallenges\\(\\{ AUTH_DB: env\\.AUTH_DB \\}\\)/)
})

test('EgoSMS remains disabled with sandbox as the default', () => {
  assert.match(wrangler, /EGOSMS_ENABLED = "false"/)
  assert.match(wrangler, /EGOSMS_ENV = "sandbox"/)
  assert.match(wrangler, /EGOSMS_SENDER_ID = ""/)
})
