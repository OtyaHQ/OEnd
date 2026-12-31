import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'

// Execute the actual TypeScript modules, changing only the file extensions of
// their local imports so Node can resolve them. No live provider or database.
const dir = mkdtempSync(join(tmpdir(), 'otya-otp-runtime-'))
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
let phone, cryptoModule
try {
  for (const name of ['crypto', 'db', 'egosms', 'bounded-json', 'secure-phone']) {
    const code = stripTypeScriptTypes(read(`src/${name}.ts`))
      .replace(/from (['"])\.\/(crypto|db|egosms|bounded-json)\1/g, (_, q, p) => `from ${q}./${p}.mjs${q}`)
    writeFileSync(join(dir, name + '.mjs'), code)
  }
  phone = await import(pathToFileURL(join(dir, 'secure-phone.mjs')).href)
  cryptoModule = await import(pathToFileURL(join(dir, 'crypto.mjs')).href)
} finally { rmSync(dir, { recursive: true, force: true }) }

function database() {
  const sql = new DatabaseSync(':memory:')
  sql.exec('PRAGMA foreign_keys = ON; CREATE TABLE users (id TEXT PRIMARY KEY, phone_number TEXT, phone_verified_at TEXT, phone_verification_method TEXT, updated_at TEXT, is_verified INTEGER DEFAULT 1); INSERT INTO users(id) VALUES (\'synthetic-user\');')
  sql.exec(read('migrations/20261125_phone_verification_challenges.sql'))
  const db = {
    prepare(query) {
      let args = []
      return {
        bind(...values) { args = values; return this },
        async first() { return sql.prepare(query).get(...args) ?? null },
        async run() { return this.execute() },
        execute() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } } },
      }
    },
    async batch(stmts) {
      sql.exec('BEGIN')
      try {
        const results = stmts.map(s => s.execute())
        sql.exec('COMMIT')
        return results
      } catch (error) { sql.exec('ROLLBACK'); throw error }
    },
  }
  return { db, sql }
}

async function fixture({ multipleRecipients = false } = {}) {
  const { db, sql } = database()
  const env = {
    AUTH_DB: db, AUTH_JWT_SECRET: 'synthetic-only-test-jwt-secret',
    OPOINT_PHONE_SERVICE_TOKEN: 'synthetic-test-service-token-not-production',
    EGOSMS_USERNAME: { get: async () => 'synthetic-provider-user' },
    EGOSMS_PASSWORD: { get: async () => 'synthetic-provider-password' },
    EGOSMS_WEBHOOK_PATH_TOKEN: 'a'.repeat(64), EGOSMS_ENABLED: 'true',
    AUTH_EDGE_RATE_LIMITER: { limit: async () => ({ success: true }) },
  }
  const now = Math.floor(Date.now() / 1000)
  const jwt = await cryptoModule.signJwt({ sub: 'synthetic-user', email: null, iat: now, exp: now + 600 }, env.AUTH_JWT_SECRET)
  const recipient = '+256700000001'
  const sent = []
  let code
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://comms.egosms.co/api/v1/json/')
    assert.equal(options.redirect, 'error')
    const payload = JSON.parse(options.body)
    assert.equal(payload.method, 'SendSms')
    if (multipleRecipients) assert.match(payload.msgdata[0].number, /^2567000000[0-9]{2}$/)
    else assert.equal(payload.msgdata[0].number, recipient.slice(1))
    code = payload.msgdata[0].message.match(/\b[A-Z][0-9]{4}\b/)[0]
    sent.push({ code, count: payload.msgdata.length })
    return Response.json({ Status: 'OK', MsgFollowUpUniqueCode: 'synthetic-tracking', Cost: 35 })
  }
  function request(path, body, headers = {}, raw = false) {
    return phone.handleSecurePhoneRoute(new Request('https://synthetic.invalid' + path, {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + jwt,
        'x-otya-service': 'opoint', 'x-otya-service-token': env.OPOINT_PHONE_SERVICE_TOKEN, ...headers },
      body: raw ? body : JSON.stringify(body),
      ...(raw && body instanceof ReadableStream ? { duplex: 'half' } : {}),
    }), env)
  }
  function delivery(status, token = env.EGOSMS_WEBHOOK_PATH_TOKEN, number = recipient.slice(1)) {
    return phone.handleEgoSmsDeliveryWebhook(new Request('https://synthetic.invalid/internal/webhooks/egosms?token=' + token, {
      method: 'POST', body: JSON.stringify({ MsgFollowUpUniqueCode: 'synthetic-tracking', number, Status: status, deliveryDate: '2026-12-01T10:00:00Z' }),
    }), env)
  }
  return { env, sql, recipient, sent, request, delivery, code: () => code,
    close() { globalThis.fetch = originalFetch; sql.close() } }
}

test('private OPoint OTP request, delivery and verification execute end to end against synthetic EgoSMS and SQLite', async () => {
  const f = await fixture()
  try {
    assert.equal((await f.request('/auth/phone/request', { phone_number: f.recipient })).status, 404)
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient }, { 'x-otya-service-token': 'invalid' })).status, 403)
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient }, { Authorization: 'Bearer invalid' })).status, 401)
    assert.equal(f.sent.length, 0)

    const response = await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })
    assert.equal(response.status, 202)
    assert.equal((await response.json()).status, 'accepted')
    assert.equal(f.sent.length, 1)
    const row = f.sql.prepare('SELECT * FROM phone_verification_challenges').get()
    assert.equal(row.provider_status, 'ACCEPTED')
    assert.equal(row.status, 'PENDING')
    assert.match(row.code_digest, /^hmac-sha256:[0-9a-f]{64}$/)
    assert.notEqual(row.code_digest, f.code())

    assert.equal((await f.delivery('Delivered', 'bad-token')).status, 401)
    assert.equal((await f.delivery('Delivered')).status, 200)
    assert.equal((await f.delivery('Failed')).status, 200)
    assert.equal((await f.delivery('Delivered', undefined, '256700000002')).status, 200)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS count FROM egosms_delivery_receipts').get().count, 1)
    assert.equal(f.sql.prepare('SELECT delivery_status FROM phone_verification_challenges').get().delivery_status, 'DELIVERED')

    const wrong = f.code() === 'A0000' ? 'A0001' : 'A0000'
    const invalidOtp = await f.request('/internal/opoint/phone/verify', { otp: wrong })
    assert.equal(invalidOtp.status, 401)
    assert.equal((await invalidOtp.json()).code, 'PHONE_CODE_INVALID')
    assert.equal(f.sql.prepare('SELECT attempt_count FROM phone_verification_challenges').get().attempt_count, 1)

    const verified = await f.request('/internal/opoint/phone/verify', { otp: f.code() })
    assert.equal(verified.status, 200)
    assert.equal((await verified.json()).status, 'verified')
    const user = f.sql.prepare('SELECT * FROM users').get()
    assert.equal(user.phone_number, f.recipient)
    assert.equal(user.phone_verification_method, 'egosms')
    assert.ok(user.phone_verified_at)
    assert.equal(f.sql.prepare('SELECT status FROM phone_verification_challenges').get().status, 'CONSUMED')
    assert.equal((await f.request('/internal/opoint/phone/verify', { otp: f.code() })).status, 401)
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 200)
    assert.equal(f.sent.length, 1)
  } finally { f.close() }
})

test('disabled transport fails closed and send limit prevents excess provider usage', async t => {
  const f = await fixture()
  try {
    f.env.EGOSMS_ENABLED = 'false'
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 503)
    assert.equal(f.sent.length, 0)
    f.env.EGOSMS_ENABLED = 'true'
    let now = Date.now()
    t.mock.method(Date, 'now', () => now)
    for (let i = 0; i < 3; i++) {
      assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 202)
      const cooldown = await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })
      assert.equal(cooldown.status, 429)
      assert.equal((await cooldown.json()).code, 'PHONE_RESEND_COOLDOWN')
      now += 60_000
    }
    const hourly = await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })
    assert.equal(hourly.status, 429)
    assert.notEqual((await hourly.json()).code, 'PHONE_RESEND_COOLDOWN')
    assert.equal(f.sent.length, 3)
  } finally { f.close() }
})

test('invalid local send configuration never creates a challenge or consumes a quota', async () => {
  const f = await fixture()
  try {
    const original = {...f.env}
    for (const change of [{EGOSMS_WEBHOOK_PATH_TOKEN:'invalid'}, {EGOSMS_USERNAME:''}, {EGOSMS_PASSWORD:{get:async()=>{throw Error('unavailable')}}}, {EGOSMS_SENDER_ID:'invalid sender'}, {EGOSMS_DAILY_SEND_LIMIT:'0'}]) {
      Object.assign(f.env, original, change)
      assert.equal((await f.request('/internal/opoint/phone/request',{phone_number:f.recipient})).status,503)
      assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM phone_verification_challenges').get().n,0)
      assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM auth_otp_rate_limits').get().n,0)
      assert.equal(f.sent.length,0)
      for(const name of Object.keys(change)) if(!(name in original)) delete f.env[name]
    }
    Object.assign(f.env,original)
    assert.equal((await f.request('/internal/opoint/phone/request',{phone_number:f.recipient})).status,202)
    assert.equal(f.sent.length,1)
  } finally { f.close() }
})

test('stopping outbound SMS does not invalidate an already dispatched OTP; undispatched challenges cannot verify', async () => {
  const f = await fixture()
  try {
    f.env.OID_SHARED_PHONE_VERIFICATION_ENABLED='true'
    assert.equal((await f.request('/auth/account/phone/request',{phone_number:f.recipient})).status,202)
    f.sql.exec("UPDATE phone_verification_challenges SET provider_status='NOT_SENT'")
    assert.equal((await f.request('/auth/account/phone/verify',{otp:f.code()})).status,401)
    assert.equal(f.sql.prepare('SELECT phone_verified_at FROM users').get().phone_verified_at,null)
    f.sql.exec("UPDATE phone_verification_challenges SET provider_status='UNKNOWN'")
    f.env.EGOSMS_ENABLED='false'
    assert.equal((await f.request('/auth/account/phone/request',{phone_number:f.recipient})).status,503)
    f.env.OID_SHARED_PHONE_VERIFICATION_ENABLED='false'
    assert.equal((await f.request('/auth/account/phone/verify',{otp:f.code()})).status,503)
    f.env.OID_SHARED_PHONE_VERIFICATION_ENABLED='true'
    assert.equal((await f.request('/auth/account/phone/verify',{otp:f.code()})).status,200)
    assert.equal(f.sent.length,1)
  } finally { f.close() }
})

test('ambiguous duplicate callback token parameters are rejected without persisting a receipt', async () => {
  const f = await fixture()
  try {
    const url='https://synthetic.invalid/internal/webhooks/egosms?token='+f.env.EGOSMS_WEBHOOK_PATH_TOKEN+'&token='+f.env.EGOSMS_WEBHOOK_PATH_TOKEN
    const response=await phone.handleEgoSmsDeliveryWebhook(new Request(url,{method:'POST',body:JSON.stringify({MsgFollowUpUniqueCode:'synthetic-tracking',number:f.recipient.slice(1),Status:'Delivered'})}),f.env)
    assert.equal(response.status,401)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM egosms_delivery_receipts').get().n,0)
  } finally { f.close() }
})


test('concurrent phone resend requests preserve the accepted challenge and send just one message', async () => {
  const f = await fixture()
  try {
    const responses = await Promise.all(Array.from({ length: 4 }, () => f.request('/internal/opoint/phone/request', { phone_number: f.recipient })))
    assert.deepEqual(responses.map(r => r.status).sort(), [202, 429, 429, 429])
    assert.equal(f.sent.length, 1)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM phone_verification_challenges').get().n, 1)
    assert.equal((await f.request('/internal/opoint/phone/verify', { otp: f.code() })).status, 200)
  } finally { f.close() }
})


test('private phone endpoints reject malformed and oversized bodies before challenge or SMS writes', async () => {
  const f = await fixture()
  try {
    for (const path of ['/internal/opoint/phone/request', '/internal/opoint/phone/verify']) {
      for (const body of [null, [], 'text']) {
        assert.equal((await f.request(path, body)).status, 400)
      }
      for (const headers of [{}, { 'content-length': '1' }, { 'content-length': '5000' }]) {
        assert.equal((await f.request(path, { padding: 'a'.repeat(5000) }, headers)).status, 400)
      }
      let cancelled = false
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(8192))
        },
        cancel() { cancelled = true },
      })
      assert.equal((await f.request(path, stream, {}, true)).status, 400)
      assert.equal(cancelled, true)
    }
    assert.equal(f.sent.length, 0)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM phone_verification_challenges').get().n, 0)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM auth_otp_rate_limits').get().n, 0)
  } finally { f.close() }
})


test('shared OID phone verification is opt-in, authenticated, normalized and uses the same challenge', async () => {
  const f = await fixture()
  try {
    const requestPath = '/auth/account/phone/request'
    const verifyPath = '/auth/account/phone/verify'
    const local = '0' + f.recipient.slice(4)
    assert.equal((await f.request(requestPath, { phone_number: local })).status, 503)
    f.env.OID_SHARED_PHONE_VERIFICATION_ENABLED = 'true'
    assert.equal((await f.request(requestPath, { phone_number: local }, { Authorization: 'Bearer invalid' })).status, 401)
    f.sql.exec('UPDATE users SET is_verified=0')
    assert.equal((await f.request(requestPath, { phone_number: local })).status, 403)
    assert.equal(f.sent.length, 0)
    f.sql.exec('UPDATE users SET is_verified=1')
    assert.equal((await f.request(requestPath, { phone_number: local }, { 'x-otya-service': '', 'x-otya-service-token': '' })).status, 202)
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 429)
    assert.equal(f.sent.length, 1)
    assert.equal((await f.request(verifyPath, { otp: f.code() }, { 'x-otya-service': '', 'x-otya-service-token': '' })).status, 200)
    const consumed = await f.request(verifyPath, { otp: f.code() })
    assert.equal(consumed.status, 401)
    assert.equal((await consumed.json()).code, 'PHONE_CODE_INVALID')
    assert.equal(f.sql.prepare('SELECT phone_number FROM users').get().phone_number, f.recipient)
  } finally { f.close() }
})


test('existing 192-bit callbacks and new 256-bit callbacks share exact authentication; short or mismatched tokens fail', async () => {
  const f = await fixture()
  try {
    f.env.EGOSMS_WEBHOOK_PATH_TOKEN = 'b'.repeat(48)
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 202)
    assert.equal((await f.delivery('Delivered', 'c'.repeat(48))).status, 401)
    assert.equal((await f.delivery('Delivered', 'b'.repeat(47))).status, 401)
    assert.equal((await f.delivery('Delivered', 'b'.repeat(64))).status, 401)
    assert.equal((await f.delivery('Delivered')).status, 200)
    f.env.EGOSMS_WEBHOOK_PATH_TOKEN = 'b'.repeat(32)
    assert.equal((await f.delivery('Delivered')).status, 401)
  } finally { f.close() }
})



test('EgoSMS callback bounds streamed bytes, rejects malformed UTF-8, and never writes malformed input', async () => {
  const f = await fixture()
  try {
    const u = 'https://synthetic.invalid/internal/webhooks/egosms?token=' + f.env.EGOSMS_WEBHOOK_PATH_TOKEN
    function callback(body, headers = {}) {
      return phone.handleEgoSmsDeliveryWebhook(new Request(u, {
        method: 'POST', headers, body,
        ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
      }), f.env)
    }
    let cancelled = false
    const oversized = new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(4097)) },
      cancel() { cancelled = true },
    })
    assert.equal((await callback(oversized, { 'content-length': '1' })).status, 413)
    assert.equal(cancelled, true)
    assert.equal((await callback('{}', { 'content-length': '4097' })).status, 413)
    assert.equal((await callback(new Uint8Array([0x7b, 0xff, 0x7d]))).status, 400)
    assert.equal((await callback('[]')).status, 400)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM egosms_delivery_receipts').get().n, 0)
  } finally { f.close() }
})

test('an unknown delivery event cannot downgrade a known failure; later success takes precedence', async () => {
  const f = await fixture()
  try {
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 202)
    assert.equal((await f.delivery('Failed')).status, 200)
    assert.equal((await f.delivery('Pending')).status, 200)
    assert.equal(f.sql.prepare('SELECT delivery_status FROM phone_verification_challenges').get().delivery_status, 'FAILED')
    assert.equal((await f.delivery('Success')).status, 200)
    assert.equal((await f.delivery('Failed')).status, 200)
    assert.equal(f.sql.prepare('SELECT delivery_status FROM phone_verification_challenges').get().delivery_status, 'DELIVERED')
  } finally { f.close() }
})

test('global spend reservation is atomic across distinct users and both phone routes', async () => {
  const f = await fixture()
  try {
    f.env.EGOSMS_DAILY_SEND_LIMIT = '1'
    f.env.OID_SHARED_PHONE_VERIFICATION_ENABLED = 'true'
    f.sql.exec("INSERT INTO users(id) VALUES ('synthetic-second')")
    const now = Math.floor(Date.now() / 1000)
    const secondJwt = await cryptoModule.signJwt({ sub: 'synthetic-second', email: null, iat: now, exp: now + 600 }, f.env.AUTH_JWT_SECRET)
    const result = await Promise.all([
      f.request('/auth/account/phone/request', { phone_number: f.recipient }),
      f.request('/internal/opoint/phone/request', { phone_number: f.recipient }, { Authorization: 'Bearer ' + secondJwt }),
    ])
    assert.deepEqual(result.map(r => r.status).sort(), [202, 429])
    assert.equal(f.sent.length, 1)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM phone_verification_challenges').get().n, 1)
  } finally { f.close() }
})

test('an invalid configured global spend reservation limit makes sending fail closed', async () => {
  const f = await fixture()
  try {
    f.env.EGOSMS_DAILY_SEND_LIMIT = '0'
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 503)
    assert.equal(f.sent.length, 0)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM phone_verification_challenges').get().n, 0)
  } finally { f.close() }
})

test('email verification precedes both paid SMS routes; ordinary email OTP paths cannot send SMS', async () => {
  const f = await fixture()
  try {
    f.env.OID_SHARED_PHONE_VERIFICATION_ENABLED = 'true'
    f.sql.exec('UPDATE users SET is_verified=0')
    for (const path of ['/auth/account/phone/request','/internal/opoint/phone/request']) {
      const response = await f.request(path, { phone_number: f.recipient })
      assert.equal(response.status, 403, path)
      assert.match((await response.json()).error,/Verify your Otya account email/)
    }
    for (const path of ['/auth/login/otp/request','/auth/login/otp/verify','/auth/forgot-password','/auth/reset-password','/auth/send-verification','/auth/verify-email']) {
      assert.equal(await f.request(path, { phone_number: f.recipient }), null, path)
    }
    assert.equal(f.sent.length, 0)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM phone_verification_challenges').get().n, 0)
  } finally { f.close() }
})

test('email-first default reserves at most ten SMS attempts across both account routes', async () => {
  const f = await fixture({ multipleRecipients: true })
  try {
    f.env.OID_SHARED_PHONE_VERIFICATION_ENABLED = 'true'
    const now = Math.floor(Date.now() / 1000)
    for (let i=1; i<=11; i++) {
      const id = 'synthetic-budget-' + i
      f.sql.prepare('INSERT INTO users(id) VALUES (?)').run(id)
      const jwt = await cryptoModule.signJwt({ sub: id, email: null, iat: now, exp: now + 600 }, f.env.AUTH_JWT_SECRET)
      const recipient = '+2567000000' + String(i).padStart(2, '0')
      const path = i%2 ? '/auth/account/phone/request' : '/internal/opoint/phone/request'
      const response = await f.request(path, { phone_number: recipient }, { Authorization: 'Bearer ' + jwt })
      assert.equal(response.status, i<=10 ? 202 : 429, 'reservation ' + i)
    }
    assert.equal(f.sent.length,10)
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM phone_verification_challenges').get().n,10)
  } finally { f.close() }
})

test('delivery receipt and challenge reconciliation are atomic even if the second write fails', async () => {
  const f = await fixture()
  try {
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 202)
    f.sql.exec("CREATE TRIGGER reject_delivery_update BEFORE UPDATE OF delivery_status ON phone_verification_challenges BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END")
    assert.equal((await f.delivery('Success')).status, 503)
    assert.equal(f.sql.prepare('SELECT count(*) AS n FROM egosms_delivery_receipts').get().n, 0)
    assert.equal(f.sql.prepare('SELECT delivery_status FROM phone_verification_challenges').get().delivery_status, 'PENDING')
    f.sql.exec('DROP TRIGGER reject_delivery_update')
    assert.equal((await f.delivery('Success')).status, 200)
    assert.equal(f.sql.prepare('SELECT delivery_status FROM phone_verification_challenges').get().delivery_status, 'DELIVERED')
  } finally { f.close() }
})

test('authenticated callback diagnostics contain only enumerated outcomes and distinguish early or unrelated receipts', async () => {
  const f = await fixture()
  const originalInfo = console.info
  const events = []
  console.info = value => events.push(JSON.parse(value))
  try {
    assert.equal((await f.delivery('Success')).status, 200)
    assert.equal((await f.request('/internal/opoint/phone/request', { phone_number: f.recipient })).status, 202)
    assert.equal((await f.delivery('Success')).status, 200)
    assert.equal((await f.delivery('Failed', undefined, '256700000002')).status, 200)
    assert.deepEqual(events, [
      {event:'egosms-delivery-report', outcome:'stored-unmatched', reportedStatus:'DELIVERED'},
      {event:'egosms-delivery-report', outcome:'correlated', reportedStatus:'DELIVERED'},
      {event:'egosms-delivery-report', outcome:'recipient-mismatch', reportedStatus:'FAILED'},
    ])
    assert.equal(f.sql.prepare('SELECT delivery_status FROM phone_verification_challenges').get().delivery_status, 'DELIVERED')
  } finally { console.info = originalInfo; f.close() }
})

test('hourly cleanup bounds receipt retention without deleting recent receipts or sending SMS', async () => {
  const f = await fixture()
  try {
    const insert = f.sql.prepare('INSERT INTO egosms_delivery_receipts(tracking_code,recipient_digest,provider_status,received_at) VALUES (?,?,?,?)')
    insert.run('synthetic-old', 'hmac-sha256:'+'a'.repeat(64), 'DELIVERED', '2026-12-01 00:00:00')
    insert.run('synthetic-recent', 'hmac-sha256:'+'b'.repeat(64), 'DELIVERED', '2026-12-08 01:00:00')
    await phone.cleanupExpiredPhoneVerificationChallenges(f.env, Date.parse('2026-12-09T00:00:00Z'))
    assert.deepEqual(f.sql.prepare('SELECT tracking_code FROM egosms_delivery_receipts').all().map(r=>r.tracking_code), ['synthetic-recent'])
    assert.equal(f.sent.length, 0)
  } finally { f.close() }
})

test('private guest notice has fixed content, verified staff, durable retry reservation and shared SMS cap', async () => {
  const f = await fixture()
  const firstFetch = globalThis.fetch
  try {
    f.sql.exec("ALTER TABLE users ADD COLUMN email TEXT; UPDATE users SET email='staff@example.invalid'")
    f.env.OID_GUEST_RECEIPT_SMS_ENABLED = 'true'
    f.env.ATLAS_GUEST_NOTICE_SERVICE_TOKEN = 'synthetic-guest-notice-service-token-only'
    f.env.EGOSMS_DAILY_SEND_LIMIT = '1'
    const token = 'a'.repeat(32)
    const body = {company_id:'company-a',branch_id:'branch-a',receipt_id:'receipt-a',
      phone_number:f.recipient,link_token:token,consent:true}
    let calls = 0
    globalThis.fetch = async (url,options) => {
      calls++
      const payload=JSON.parse(options.body)
      assert.equal(payload.method,'SendSms')
      assert.equal(payload.msgdata.length,1)
      assert.equal(payload.msgdata[0].number,f.recipient.slice(1))
      assert.equal(payload.msgdata[0].message,
        'Otya: Transaction recorded. Keep your printed receipt. View your copy: https://otya.site/receipts#'+token)
      return Response.json({Status:'OK',MsgFollowUpUniqueCode:'synthetic-guest-tracking',Cost:35})
    }
    const now=Math.floor(Date.now()/1000)
    const jwt=await cryptoModule.signJwt({sub:'synthetic-user',email:'staff@example.invalid',iat:now,exp:now+600},f.env.AUTH_JWT_SECRET)
    const request=(value=body,headers={},origin='https://oid')=>phone.handleSecurePhoneRoute(new Request(origin+'/internal/atlas/guest-receipt-notice',{
      method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+jwt,
        'x-otya-service':'atlas-guest-notices','x-otya-service-token':f.env.ATLAS_GUEST_NOTICE_SERVICE_TOKEN,...headers},
      body:JSON.stringify(value)}),f.env)
    assert.equal((await request(body,{},'https://external.invalid')).status,403)
    assert.equal((await request(body,{'x-otya-service-token':'wrong'})).status,403)
    assert.equal((await request({...body,consent:false})).status,400)
    assert.equal((await request({...body,message:'arbitrary'})).status,400)
    f.env.OID_GUEST_RECEIPT_SMS_ENABLED='false'
    assert.equal((await request()).status,503)
    f.env.OID_GUEST_RECEIPT_SMS_ENABLED='true'
    assert.equal(calls,0)
    const sent=await request()
    assert.equal(sent.status,202)
    assert.deepEqual(await sent.json(),{ok:true,status:'accepted'})
    assert.equal((await request()).status,409)
    assert.equal((await request({...body,receipt_id:'receipt-b'})).status,429)
    assert.equal((await f.request('/internal/opoint/phone/request',{phone_number:f.recipient})).status,429)
    assert.equal(calls,1)
    const row=f.sql.prepare('SELECT recipient_digest,provider_status FROM egosms_delivery_receipts').get()
    assert.match(row.recipient_digest,/^hmac-sha256:[0-9a-f]{64}$/)
    assert.equal(row.provider_status,'UNKNOWN')
    assert.equal(f.sql.prepare('SELECT count(*) AS n FROM auth_otp_rate_limits WHERE bucket_key LIKE ?').get('%'+f.recipient+'%').n,0)
  } finally {globalThis.fetch=firstFetch;f.close()}
})
