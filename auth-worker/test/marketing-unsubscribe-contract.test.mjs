import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('one-click unsubscribe is signed, expiring, POST-only and scoped to an Omy campaign', () => {
  const source = read('src/marketing-unsubscribe.ts')
  assert.ok(source.includes('/auth/marketing/unsubscribe'))
  assert.ok(source.includes("request.method === 'GET'"))
  assert.ok(source.includes('form method="post"'))
  assert.ok(source.includes("request.method !== 'POST'"))
  assert.ok(source.includes('crypto.subtle.importKey'))
  assert.ok(source.includes('otya-marketing-unsubscribe:v1'))
  assert.ok(source.includes('safeEqual(suppliedSignature, expected)'))
  assert.ok(source.includes("form.get('List-Unsubscribe') !== 'One-Click'"))
  assert.ok(source.includes("product_code = 'OMY_PLAY'"))
  assert.ok(source.includes("reason = CASE"))
  assert.ok(source.includes("'USER_UNSUBSCRIBED'"))
  assert.ok(source.includes('marketing_consent = 0'))
  assert.ok(source.includes("VALUES (?,?,'marketing',NULL,'withdrawn','account',CURRENT_TIMESTAMP)"))
})

test('Omy marketing sends include one-click headers and re-check consent and suppression at send time', () => {
  const source = read('src/omy-product-updates.ts')
  const entry = read('src/production-entrypoint.ts')
  const manifest = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
  assert.ok(source.includes("env.PRODUCT_UPDATE_EMAIL_ENABLED !== 'true'"))
  assert.ok(source.includes('JOIN user_consents c ON c.user_id=u.id'))
  assert.ok(source.includes('LEFT JOIN marketing_suppressions s ON s.user_id=u.id'))
  assert.ok(source.includes('marketing_consent'))
  assert.ok(source.includes("'List-Unsubscribe': '<' + unsubscribeUrl + '>'"))
  assert.ok(source.includes("'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'"))
  assert.ok(source.includes('buildMarketingUnsubscribeUrl'))
  assert.ok(entry.includes('handleMarketingUnsubscribe(request, env)'))
  assert.ok(entry.includes('dispatchProductUpdateCampaigns(env)'))
  assert.ok(manifest.includes('PRODUCT_UPDATE_EMAIL_ENABLED = "false"'))
  assert.ok(manifest.includes('*/5 * * * *'))
})

test('Omy release email intake is private, idempotent and campaign-scoped', () => {
  const source = read('src/omy-product-updates.ts')
  assert.ok(source.includes('/internal/notifications/omy/release'))
  assert.ok(source.includes('PRODUCT_UPDATE_SERVICE_TOKEN'))
  assert.ok(source.includes('x-otya-service'))
  assert.ok(source.includes('omy-play-release:'))
  assert.ok(source.includes('INSERT OR IGNORE INTO product_update_campaigns'))
  assert.ok(source.includes("'OMY_PLAY'"))
  assert.match(source, /const OMY_DOWNLOAD_URL = 'https:\\/\\/otya\\.site\\/download\\/omy-play'/)
})
