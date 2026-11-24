import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the existing Omy release workflow queues a consent-gated OID email campaign', () => {
  const workflow = readFileSync(new URL('../src/release-workflow.mjs', import.meta.url), 'utf8')
  const sender = readFileSync(new URL('../src/lib/product-update-email.mjs', import.meta.url), 'utf8')
  const manifest = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
  assert.ok(workflow.includes('queueOmyReleaseEmail'))
  assert.ok(workflow.includes('queue opted-in Omy product update emails'))
  assert.ok(sender.includes('https://oid/internal/notifications/omy/release'))
  assert.ok(sender.includes("x-otya-service': 'oend'"))
  assert.ok(manifest.includes('binding = "PRODUCT_UPDATE_SERVICE_TOKEN"'))
})

test('Telegram remains an outbound announcement channel, not an account or OTP channel', () => {
  const workflow = readFileSync(new URL('../src/release-workflow.mjs', import.meta.url), 'utf8')
  assert.ok(workflow.includes("announceRelease(this.env, release)"))
  assert.ok(workflow.includes('queueOmyReleaseEmail'))
  assert.ok(!workflow.includes('TELEGRAM_AUTH'))
})
