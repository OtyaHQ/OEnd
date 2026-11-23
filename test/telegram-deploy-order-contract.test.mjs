import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const telegramSmoke = readFileSync(new URL('../.github/workflows/telegram-provider-smoke.yml', import.meta.url), 'utf8')
const deploy = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
const obsoleteSecretSync = new URL('../.github/workflows/telegram-auth-secret.yml', import.meta.url)

test('Telegram notification deep smoke stays manual while canonical deploy performs lightweight verification', () => {
  assert.equal(existsSync(obsoleteSecretSync), false)

  // Deep provider diagnostics are intentionally manual. Do not restore a
  // workflow_run trigger here: that fan-out multiplied Actions runs after
  // every deploy without increasing release authority.
  assert.match(telegramSmoke, /workflow_dispatch:/)
  assert.doesNotMatch(telegramSmoke, /workflow_run:/)
  assert.doesNotMatch(telegramSmoke, /workflows: \['Deploy OTYA to Cloudflare'\]/)
  assert.doesNotMatch(telegramSmoke, /workflow_run\.conclusion/)
  assert.doesNotMatch(telegramSmoke, /workflow_run\.head_branch/)

  assert.match(telegramSmoke, /Verify Telegram authentication endpoints are disabled/)
  assert.match(telegramSmoke, /TELEGRAM_AUTH_DISABLED/)
  assert.match(telegramSmoke, /test "\$status" = "400"/)
  assert.match(telegramSmoke, /Check Telegram handoff page/)
  assert.match(telegramSmoke, /test "\$status" = "200"/)
  assert.doesNotMatch(telegramSmoke, /grep -q 'authorization_url'/)

  assert.match(deploy, /verify-production:/)
  assert.match(deploy, /Verify core trust surfaces and Smoke-test OTYA public surfaces/)
})
