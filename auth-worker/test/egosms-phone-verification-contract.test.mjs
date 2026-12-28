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
    // Execute the actual SQL used by the webhook, not a duplicate.
    const sql = phone.match(/prepare\(\`(\s*INSERT INTO egosms_delivery_receipts[\s\S]*?)\`\)/)?.[1]
    assert.ok(sql)
    const insert = db.prepare(sql)
    const original = '2026-11-25T10:00:00.000Z'
    const digest = 'hmac-sha256:'+'b'.repeat(64)
    insert.run('track-12345678',digest,'DELIVERED',original)
    insert.run('track-12345678',digest,'UNKNOWN','2026-11-25T11:00:00.000Z')
    insert.run('track-12345678','hmac-sha256:'+'c'.repeat(64),'FAILED',null)
    const receipt = db.prepare('SELECT * FROM egosms_delivery_receipts WHERE tracking_code=?').get('track-12345678')
    assert.equal(receipt.provider_status, 'DELIVERED')
    assert.equal(receipt.provider_delivery_at, original)
    assert.equal(receipt.recipient_digest, digest)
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
test('legacy aliases remain retired; shared account and private Atlas routes use one OID verifier', () => {
  assert.match(phone, /OPOINT_PHONE_SERVICE_TOKEN/)
  assert.match(phone, /OPOINT_PHONE_VERIFICATION_ONLY/)
  assert.ok(phone.includes("'/auth/account/phone/request'"))
  assert.ok(phone.includes("'/auth/account/phone/verify'"))
  assert.match(wrangler, /OID_SHARED_PHONE_VERIFICATION_ENABLED = "false"/)
  assert.ok(phone.includes("'/internal/opoint/phone/request'"))
  assert.ok(phone.includes("'/internal/opoint/phone/verify'"))
  assert.match(phone, /x-otya-service-token/)
  assert.match(phone, /x-otya-service/)
  assert.match(phone, /expectedSecret.length < 32/)
  assert.match(phone, /Otya: Your verification code/)
  assert.match(phone, /We could not send the verification message/)
  assert.match(phone, /We could not confirm whether the message was sent/)
  assert.doesNotMatch(phone, /SMS provider rejected the verification message|Provider response was inconclusive/)
  assert.match(wrangler, /binding = "OPOINT_PHONE_SERVICE_TOKEN"/)
})

test('replacement challenges reset delivery status and reject mismatched receipt updates', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, phone_number TEXT, phone_verified_at TEXT, phone_verification_method TEXT)')
    db.exec(migration)
    db.prepare('INSERT INTO users(id) VALUES (?)').run('u1')
    const upsert = phone.match(/prepare\(\`(\s*INSERT INTO phone_verification_challenges[\s\S]*?)\`\)/)?.[1]
    assert.ok(upsert)
    const challenge = db.prepare(upsert)
    const digest = 'hmac-sha256:'+'a'.repeat(64)
    const phoneNumber = '+256700111222'
    const expiry = '2026-11-25T12:00:00.000Z'
    challenge.run('u1','c1',phoneNumber,digest,expiry)
    db.exec("UPDATE phone_verification_challenges SET provider_tracking_code='old-track',delivery_status='DELIVERED',delivery_at='2026-11-25T10:00:00.000Z'")
    challenge.run('u1','c2',phoneNumber,digest,expiry)
    const row = db.prepare('SELECT * FROM phone_verification_challenges WHERE user_id=?').get('u1')
    assert.equal(row.challenge_id, 'c2')
    assert.equal(row.provider_tracking_code, null)
    assert.equal(row.delivery_status, 'PENDING')
    assert.equal(row.delivery_at, null)

    db.exec("UPDATE phone_verification_challenges SET provider_tracking_code='new-track'")
    db.prepare('INSERT INTO egosms_delivery_receipts (tracking_code,recipient_digest,provider_status) VALUES (?,?,?)')
      .run('new-track', 'hmac-sha256:'+'b'.repeat(64), 'DELIVERED')
    const update = phone.match(/prepare\(\`(\s*UPDATE phone_verification_challenges\s+SET delivery_status=\([\s\S]*?)\`\)/)?.[1]
    assert.ok(update)
    const updateReceipt = db.prepare(update)
    assert.equal(updateReceipt.run('new-track',digest,'new-track',digest,'new-track',phoneNumber.slice(1),digest).changes, 0)
    assert.equal(db.prepare('SELECT delivery_status FROM phone_verification_challenges WHERE user_id=?').get('u1').delivery_status, 'PENDING')
  } finally { db.close() }
})


test('phone send cooldown uses an atomic shared reservation before issuing or counting another message', () => {
  assert.match(phone, /RESEND_COOLDOWN_SECONDS = 60/)
  const reserve = phone.indexOf('await bump(env, `phone-send-cooldown:')
  assert.ok(reserve > 0 && reserve < phone.indexOf('const [byUser, byPhone, byIp]'))
  assert.ok(reserve < phone.indexOf('const challengeId = crypto.randomUUID()'))
  assert.match(phone, /PHONE_RESEND_COOLDOWN/)
  const sql = phone.match(/prepare\(\x60(\s*INSERT INTO auth_otp_rate_limits[\s\S]*?)\x60\)/)?.[1]
  assert.ok(sql)
  const db = new DatabaseSync(':memory:')
  try {
    db.exec("CREATE TABLE auth_otp_rate_limits (bucket_key TEXT PRIMARY KEY, window_started_at INTEGER, request_count INTEGER, updated_at TEXT)")
    const stmt = db.prepare(sql)
    const reserveAt = (key, now) => stmt.get(key, now, now - 60, now - 60, now - 60, 1)
    assert.equal(reserveAt('account-one', 1000).request_count, 1)
    assert.equal(reserveAt('account-one', 1000), undefined)
    assert.equal(reserveAt('account-one', 1059), undefined)
    assert.equal(reserveAt('account-two', 1001).request_count, 1)
    assert.equal(reserveAt('account-one', 1060).request_count, 1)
  } finally { db.close() }
})


test('provider send, readiness and webhook ingress share one callback token format policy', () => {
  assert.match(provider, /isEgoSmsCallbackToken\(callbackToken\)/)
  assert.match(provider, /isEgoSmsCallbackToken\(callback.value\)/)
  assert.match(phone, /isEgoSmsCallbackToken\(expectedToken\)/)
})

