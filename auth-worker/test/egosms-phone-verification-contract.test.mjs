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

test('phone challenges and delivery receipts migrate with keyed digests and no plaintext OTP', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA foreign_keys = ON')
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, phone_number TEXT, phone_verified_at TEXT, phone_verification_method TEXT)')
    db.exec(migration)
    const columns = db.prepare('PRAGMA table_info(phone_verification_challenges)').all().map(row => row.name)
    assert.deepEqual(columns, [
      'user_id','challenge_id','phone_number','code_digest','attempt_count','expires_at',
      'status','provider_status','provider_tracking_code','delivery_status','delivery_at',
      'created_at','consumed_at',
    ])
    assert.equal(columns.includes('otp'), false)
    assert.equal(columns.includes('plaintext_code'), false)
    db.prepare('INSERT INTO users(id) VALUES (?)').run('u1')
    db.prepare(`INSERT INTO phone_verification_challenges
      (user_id,challenge_id,phone_number,code_digest,expires_at)
      VALUES(?,?,?,?,?)`).run(
        'u1','c1','+256700111222','hmac-sha256:'+'a'.repeat(64),
        new Date(Date.now()+600000).toISOString(),
      )
    db.prepare('DELETE FROM users WHERE id=?').run('u1')
    assert.equal(db.prepare('SELECT count(*) AS n FROM phone_verification_challenges').get().n, 0)
    const receiptColumns = db.prepare('PRAGMA table_info(egosms_delivery_receipts)').all().map(row => row.name)
    assert.deepEqual(receiptColumns, [
      'tracking_code','recipient_digest','provider_status','provider_delivery_at','received_at',
    ])
  } finally { db.close() }
})

test('delivery receipt is idempotent and does not retain the recipient phone number', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, phone_number TEXT, phone_verified_at TEXT, phone_verification_method TEXT)')
    db.exec(migration)
    const insert = db.prepare(`
      INSERT INTO egosms_delivery_receipts
        (tracking_code,recipient_digest,provider_status,provider_delivery_at,received_at)
      VALUES (?,?,?,?,datetime('now'))
      ON CONFLICT(tracking_code) DO UPDATE SET
        recipient_digest=excluded.recipient_digest,
        provider_status=CASE
          WHEN egosms_delivery_receipts.provider_status='DELIVERED' THEN 'DELIVERED'
          ELSE excluded.provider_status
        END,
        provider_delivery_at=COALESCE(excluded.provider_delivery_at,egosms_delivery_receipts.provider_delivery_at),
        received_at=datetime('now')
    `)
    insert.run('track-12345678','hmac-sha256:'+'b'.repeat(64),'DELIVERED',new Date().toISOString())
    insert.run('track-12345678','hmac-sha256:'+'b'.repeat(64),'UNKNOWN',null)
    const receipt = db.prepare('SELECT * FROM egosms_delivery_receipts WHERE tracking_code=?').get('track-12345678')
    assert.equal(receipt.provider_status, 'DELIVERED')
    assert.equal('number' in receipt, false)
    assert.equal('phone_number' in receipt, false)
  } finally { db.close() }
})

test('OID phone verification is authenticated and keeps the existing A1234 OTP contract', () => {
  assert.match(phone, /generateOtp\(\)/)
  assert.match(phone, /CODE_RE = \/\^\[A-Z\]\[0-9\]\{4\}\$\//)
  assert.match(phone, /verifyJwt\(/)
  assert.match(entrypoint, /handleSecurePhoneRoute\(request, env\)/)
  assert.match(phone, /OTP_TTL_SECONDS = 10 \* 60/)
})

test('phone sends, verification attempts and one-time consumption are bounded', () => {
  assert.match(phone, /MAX_SENDS_PER_USER = 3/)
  assert.match(phone, /MAX_SENDS_PER_PHONE = 3/)
  assert.match(phone, /MAX_SENDS_PER_IP = 12/)
  assert.match(phone, /MAX_ATTEMPTS = 5/)
  assert.match(phone, /batchDb\.batch\(\[/)
  assert.match(phone, /status='CONSUMED'/)
  assert.match(phone, /attempt_count=attempt_count\+1/)
  assert.match(phone, /phone_verified_at IS NULL/)
})

test('EgoSMS transport uses the documented live JSON endpoint and Uganda number convention', () => {
  assert.match(provider, /https:\/\/comms\.egosms\.co\/api\/v1\/json\//)
  assert.match(provider, /method: "SendSms"/)
  assert.match(provider, /userdata: auth/)
  assert.match(provider, /number: recipientE164\.slice\(1\)/)
  assert.match(provider, /msgdata/)
  assert.match(provider, /priority: 1/)
  assert.match(provider, /EGOSMS_LIVE_ENDPOINT/)
  assert.doesNotMatch(provider, /comms-test\.pahappa\.net/)
  assert.doesNotMatch(provider, /Authorization:/)
})

test('Uganda E.164 validation accepts +256 numbers and rejects malformed numbers', () => {
  const pattern = provider.match(/UGANDA_E164_PHONE_RE = \/(.*?)\//)?.[1]
  assert.ok(pattern, 'shared Uganda E.164 regex must be defined')
  const validPhone = new RegExp(pattern)
  assert.equal(validPhone.test('+256700111222'), true)
  assert.equal(validPhone.test('256700111222'), false)
  assert.equal(validPhone.test('+25670011122'), false)
  assert.equal(validPhone.test('+255700111222'), false)
  assert.match(provider, /UGANDA_E164_PHONE_RE\.test\(recipientE164\)/)
  assert.match(phone, /UGANDA_E164_PHONE_RE\.test\(phone\)/)
})

test('EgoSMS account default sender ID is supported and the local balance method is available', () => {
  assert.match(provider, /senderId \? \{ senderid: senderId \} : \{\}/)
  assert.match(provider, /getEgoSmsLocalBalance/)
  assert.ok(provider.includes('callEgoSms(env, "Balance", { walletType: "Local" })'))
  assert.match(provider, /walletType: "Local"/)
})

test('EgoSMS secrets are obtained from Cloudflare Secrets Store bindings, not source or GitHub', () => {
  assert.match(wrangler, /binding = "EGOSMS_USERNAME"/)
  assert.match(wrangler, /binding = "EGOSMS_PASSWORD"/)
  assert.match(wrangler, /binding = "EGOSMS_WEBHOOK_PATH_TOKEN"/)
  assert.match(wrangler, /store_id = "a1df6b906c6e4c1da6e7687330ea0f9c"/)
  assert.match(wrangler, /EGOSMS_ENABLED = "false"/)
  assert.doesNotMatch(wrangler, /EGOSMS_ENV/)
})

test('EgoSMS distinguishes an API rejection from an ambiguous transport outcome and never blindly retries', () => {
  assert.match(provider, /payload\?\.Status === "Failed"/)
  assert.match(provider, /EgoSmsOutcomeUnknownError/)
  assert.match(phone, /automatic retry is suppressed/)
  assert.match(provider, /No automatic retry/)
})

test('delivery webhook is token protected, bounded, persisted and query-string redaction remains on', () => {
  assert.match(phone, /handleEgoSmsDeliveryWebhook/)
  assert.match(phone, /EGOSMS_WEBHOOK_PATH_TOKEN/)
  assert.match(phone, /constantTimeEqual\(suppliedToken, expectedToken\)/)
  assert.match(phone, /egosms_delivery_receipts/)
  assert.match(phone, /provider_tracking_code/)
  assert.match(phone, /recipientDigest/)
  assert.match(wrangler, /redact_query_string = true/)
  assert.ok(entrypoint.includes('handleEgoSmsDeliveryWebhook(request, env)'))
})

test('expired phone challenges are removed on the existing OID hourly schedule', () => {
  assert.match(phone, /cleanupExpiredPhoneVerificationChallenges/)
  assert.ok(entrypoint.includes('cleanupExpiredPhoneVerificationChallenges({ AUTH_DB: env.AUTH_DB })'))
})
test('shared OID phone routes are retired and only private Opoint service routes reach EgoSMS', () => {
  assert.match(phone, /OPOINT_PHONE_SERVICE_TOKEN/)
  assert.match(phone, /OPOINT_PHONE_VERIFICATION_ONLY/)
  assert.ok(phone.includes("'/internal/opoint/phone/request'"))
  assert.ok(phone.includes("'/internal/opoint/phone/verify'"))
  assert.match(phone, /x-otya-service-token/)
  assert.match(phone, /x-otya-service/)
  assert.match(phone, /expectedSecret.length < 32/)
  assert.match(phone, /Otya · Opoint: Your verification code/)
  assert.match(phone, /We couldn't send the verification message/)
  assert.match(phone, /We couldn't confirm whether the message was sent/)
  assert.doesNotMatch(phone, /SMS provider rejected the verification message|Provider response was inconclusive/)
  assert.match(wrangler, /binding = "OPOINT_PHONE_SERVICE_TOKEN"/)
})

