import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Opoint account notices use a private service-token route and never accept recipient email', () => {
  const source = read('src/opoint-account-notifications.ts')
  const entry = read('src/production-entrypoint.ts')
  const manifest = read('wrangler.toml')

  assert.ok(source.includes('/internal/notifications/opoint/account-event'))
  assert.ok(source.includes('x-otya-service'))
  assert.ok(source.includes('matchesServiceToken'))
  assert.ok(source.includes('OPOINT_INVITE_SERVICE_TOKEN'))
  assert.ok(source.includes('SELECT email,name,is_verified FROM users WHERE id = ? LIMIT 1'))
  assert.ok(!source.includes('body.email'))
  assert.ok(!source.includes('body.to'))
  assert.ok(source.includes('recipient?.is_verified'))
  assert.ok(source.includes("idempotencyKey: 'opoint/account-event/' + eventKey"))
  assert.ok(source.includes('Otya <noreply@otya.site>'))
  assert.ok(source.includes('Atlas service notice: membership update'))
  assert.ok(source.includes('your Atlas workspace'))
  assert.ok(entry.includes('handleOpointStaffAccountEvent'))
  assert.ok(manifest.includes('secret_name = "OPOINT_INVITE_SERVICE_TOKEN"'))
})

test('Opoint lifecycle account notices are transactional and separate from marketing consent', () => {
  const source = read('src/opoint-account-notifications.ts')
  for (const event of [
    'INVITATION_ACCEPTED',
    'MEMBERSHIP_ACTIVATED',
    'MEMBERSHIP_SUSPENDED',
    'MEMBERSHIP_RESUMED',
    'MEMBERSHIP_REVOKED',
  ]) {
    assert.ok(source.includes(event))
  }
  assert.ok(source.includes('EVENT_STATUS[eventType] !== status'))
  assert.ok(!source.includes('marketing_consent'))
  assert.ok(!source.includes('product_update_campaigns'))
  assert.ok(!source.includes('dispatchProductUpdateCampaigns'))
})
