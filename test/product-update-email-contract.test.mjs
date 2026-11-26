import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Omy release workflow queues the optional account-consented email through private OID binding', () => {
  const helper = read('src/lib/product-update-email.mjs')
  const workflow = read('src/release-workflow.mjs')

  assert.ok(helper.includes('env.AUTH.fetch'))
  assert.ok(helper.includes('/internal/notifications/omy/release'))
  assert.ok(helper.includes('PRODUCT_UPDATE_SERVICE_TOKEN'))
  assert.ok(helper.includes("x-otya-service': 'oend'"))
  assert.ok(helper.includes("status: 'not-configured'"))
  assert.ok(workflow.includes("queue optional Omy product-update email"))
  assert.ok(workflow.includes('queueOmyReleaseEmail(this.env, release)'))
  assert.ok(workflow.includes('productUpdateEmail'))
  assert.ok(!helper.includes('api.resend.com'))
})
