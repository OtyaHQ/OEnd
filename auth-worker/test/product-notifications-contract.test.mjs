import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Omy release emails enter OID through an exact service-only route', () => {
  const notifications = read('src/product-notifications.ts')
  const entry = read('src/production-entrypoint.ts')
  const release = readFileSync(new URL('../../src/release-workflow.mjs', import.meta.url), 'utf8')
  const manifest = readFileSync(new URL('../../wrangler.toml', import.meta.url), 'utf8')
  assert.ok(notifications.includes('/internal/notifications/omy/release'))
  assert.ok(notifications.includes("authorizedService(request, 'oend', env.PRODUCT_UPDATE_SERVICE_TOKEN)"))
  assert.ok(notifications.includes("eventKey = 'omy-play-release:' + tag"))
  assert.ok(notifications.includes("id: 'otya-updates-1'"))
  assert.ok(notifications.includes('marketing_consent=1'))
  assert.ok(notifications.includes('u.is_verified=1'))
  assert.ok(entry.includes('dispatchProductUpdateCampaigns'))
  assert.ok(release.includes('queueOmyReleaseEmail'))
  assert.ok(manifest.includes('binding = "PRODUCT_UPDATE_SERVICE_TOKEN"'))
})

test('product update delivery is retryable, idempotent and consent checked at send time', () => {
  const notifications = read('src/product-notifications.ts')
  const migration = read('migrations/20261124_product_email_notifications.sql')
  assert.ok(notifications.includes('otya-product-update/'))
  assert.ok(notifications.includes('attempts<3'))
  assert.ok(notifications.includes("SET status='SKIPPED'"))
  assert.ok(notifications.includes('c.marketing_consent=1'))
  assert.ok(migration.includes('marketing_consent INTEGER NOT NULL DEFAULT 0'))
  assert.ok(migration.includes('UNIQUE'))
})

test('Opoint account notices resolve verified recipients from OID and never accept an address', () => {
  const notifications = read('src/product-notifications.ts')
  assert.ok(notifications.includes('/internal/notifications/opoint/account-event'))
  assert.ok(notifications.includes("authorizedService(request, 'opoint', env.OPOINT_INVITE_SERVICE_TOKEN)"))
  assert.ok(notifications.includes('SELECT email,name,is_verified FROM users WHERE id = ?'))
  assert.ok(notifications.includes('OPOINT_EVENTS'))
})
