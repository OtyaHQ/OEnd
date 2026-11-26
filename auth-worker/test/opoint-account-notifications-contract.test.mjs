import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Opoint account notices use a private service-token route and never accept recipient email', () => {
  const source = read('src/opoint-account-notifications.ts')
  const entry = read('src/production-entrypoint.ts')
  const manifest = read('wrangler.toml')

  assert.match(source, /\\/internal\\/notifications\\/opoint\\/account-event/)
  assert.match(source, /x-otya-service/)
  assert.match(source, /matchesServiceToken/)
  assert.match(source, /OPOINT_INVITE_SERVICE_TOKEN/)
  assert.match(source, /SELECT email,name,is_verified FROM users WHERE id = \\? LIMIT 1/)
  assert.doesNotMatch(source, /body\\.email|body\\.to/)
  assert.match(source, /recipient\\?\\.is_verified/)
  assert.match(source, /idempotencyKey: 'opoint\\/account-event\\/' \\+ eventKey/)
  assert.match(source, /Otya <noreply@otya\\.site>/)
  assert.match(entry, /handleOpointStaffAccountEvent/)
  assert.match(manifest, /secret_name = "OPOINT_INVITE_SERVICE_TOKEN"/)
})

test('Opoint lifecycle account notices are transactional and separate from marketing consent', () => {
  const source = read('src/opoint-account-notifications.ts')
  assert.match(source, /INVITATION_ACCEPTED/)
  assert.match(source, /MEMBERSHIP_ACTIVATED/)
  assert.match(source, /MEMBERSHIP_SUSPENDED/)
  assert.match(source, /MEMBERSHIP_RESUMED/)
  assert.match(source, /MEMBERSHIP_REVOKED/)
  assert.doesNotMatch(source, /marketing_consent|product_update_campaigns|dispatchProductUpdateCampaigns/)
})
