import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const deploy = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')

test('production deploy provisions the OEnd-to-OID webhook token only in Cloudflare Secrets Store', () => {
  assert.match(deploy, /Ensure OEnd-to-OID webhook credential exists in Cloudflare Secrets Store/)
  assert.match(deploy, /openssl rand -hex 48/)
  assert.match(deploy, /secrets_store\/stores\//)
  assert.match(deploy, /RESEND_WEBHOOK_SERVICE_TOKEN/)
  assert.match(deploy, /scopes:\["workers"\]/)
  assert.match(deploy, /value remains write-only/)
  assert.doesNotMatch(deploy, /GITHUB_OUTPUT.*RESEND_WEBHOOK_SERVICE_TOKEN/)
  assert.doesNotMatch(deploy, /echo .*\$token|echo .*\$payload/)
})

test('OID and OEnd deployments verify the secret-store binding after deployment', () => {
  const bindingAssertion = 'name == "RESEND_WEBHOOK_SERVICE_TOKEN" and .type == "secrets_store_secret"'
  assert.equal(deploy.split(bindingAssertion).length - 1, 2, 'OID and OEnd must both verify the dedicated binding')
  assert.match(deploy, /secret_name == "RESEND_WEBHOOK_SERVICE_TOKEN"/)
  assert.ok(deploy.includes('assert_service AUTH oid'))
  assert.ok(deploy.includes('assert_service OMY_PLAY_API omy-play'))
})

test('new webhook verification remains disabled until signed-delivery cutover is proven', () => {
  const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
  assert.match(config, /RESEND_WEBHOOK_VIA_OID = "false"/)
})
