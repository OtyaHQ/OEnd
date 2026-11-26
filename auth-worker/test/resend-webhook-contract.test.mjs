import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('OID Resend webhook ingress is a private OEnd-only route', () => {
  const source = read('src/production-entrypoint.ts')
  const config = read('wrangler.toml')
  assert.ok(source.includes("url.pathname !== '/internal/webhooks/resend'"))
  assert.ok(source.includes("request.headers.get('x-otya-service') !== 'oend'"))
  assert.ok(source.includes('RESEND_WEBHOOK_SERVICE_TOKEN'))
  assert.ok(source.includes('matchesInternalServiceSecret'))
  assert.ok(source.includes("request.headers.get('svix-id')"))
  assert.ok(source.includes("request.headers.get('svix-timestamp')"))
  assert.ok(source.includes("request.headers.get('svix-signature')"))
  assert.ok(config.includes('binding = "RESEND_WEBHOOK_SERVICE_TOKEN"'))
})

test('OID webhook verifier enforces the raw Svix signature, time tolerance, body bound and event allowlist', () => {
  const source = read('src/production-entrypoint.ts')
  assert.ok(source.includes('RESEND_WEBHOOK_MAX_BODY_BYTES = 256 * 1024'))
  assert.ok(source.includes('RESEND_WEBHOOK_TOLERANCE_SECONDS = 5 * 60'))
  assert.ok(source.includes('HMAC'))
  assert.ok(source.includes('SHA-256'))
  assert.ok(source.includes('rawBody'))
  assert.ok(source.includes('constantTimeBytesEqual'))
  for (const name of ['email.sent','email.delivered','email.delivery_delayed','email.complained','email.bounced','email.failed','email.suppressed']) {
    assert.ok(source.includes(name), 'missing operational event ' + name)
  }
})

test('OID event persistence is idempotent and privacy-minimal', () => {
  const source = read('src/production-entrypoint.ts')
  const schema = read('schema.sql')
  const repair = read('scripts/repair-remote-schema.sh')
  assert.ok(source.includes('INSERT OR IGNORE INTO resend_webhook_events'))
  assert.ok(schema.includes('svix_id TEXT PRIMARY KEY'))
  assert.ok(schema.includes('event_type TEXT NOT NULL'))
  assert.ok(repair.includes('CREATE TABLE IF NOT EXISTS resend_webhook_events'))
  assert.ok(repair.includes('idx_resend_webhook_events_type_received'))
  const table = schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS resend_webhook_events'))
  assert.equal(/recipient|subject|body|payload|attachment/i.test(table), false)
})


test('permanent Omy bounces and complaints atomically suppress the matched account', () => {
  const source = read('src/production-entrypoint.ts')
  assert.match(source, /eventType === 'email\.complained'/)
  assert.match(source, /eventType === 'email\.bounced' && bounce\?\.type === 'Permanent'/)
  assert.match(source, /env\.AUTH_DB\.batch\(\[claim, suppression, withdrawConsent, recordWithdrawal\]\)/)
  assert.match(source, /changes\(\) > 0/)
  assert.match(source, /JOIN product_update_campaigns c ON c\.id = d\.campaign_id/)
  assert.match(source, /c\.product_code = 'OMY_PLAY'/)
  assert.match(source, /UPDATE user_consents/)
  assert.match(source, /marketing_consent = 0/)
  assert.match(source, /INSERT INTO consent_events/)
  assert.match(source, /marketing_suppressions\.reason = 'ADMIN_SUPPRESSION'/)
})


test('Omy provider events are not claimed before their returned delivery ID is persisted', () => {
  const source = read('src/production-entrypoint.ts')
  assert.match(source, /const rawTags = data\.tags/)
  assert.match(source, /value === 'omy-play'/)
  assert.match(source, /if \(suppressionReason && emailId && hasOmyProductTag\)/)
  assert.match(source, /WHERE d\.email_id = \? AND c\.product_code = 'OMY_PLAY'/)
  assert.match(source, /if \(!mappedDelivery\) throw new Error\('Omy provider event is waiting for its delivery mapping'\)/)
  const preflight = source.indexOf('Omy provider event is waiting for its delivery mapping')
  const claim = source.indexOf('INSERT OR IGNORE INTO resend_webhook_events')
  assert.ok(preflight > 0 && claim > preflight)
})
