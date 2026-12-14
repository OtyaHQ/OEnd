import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Telegram runtime self-heals only the Otya notification webhook', () => {
  const entry = read('src/telegram-entrypoint.mjs')
  assert.match(entry, /getTelegramWebhookInfo/)
  assert.match(entry, /setTelegramWebhook/)
  assert.match(entry, /TELEGRAM_WEBHOOK_URL = 'https:\/\/otya\.site\/api\/telegram\/webhook'/)
  assert.match(entry, /telegram:webhook:fingerprint:v1/)
  assert.match(entry, /\/api\/telegram\/status/)
  assert.match(entry, /purpose: 'announcements_release_posts_and_event_notifications'/)
  assert.match(entry, /webhook_configured/)
  assert.doesNotMatch(entry, /AI_SUPPORT|probeO|ownerChallengeFromUpdate|telegram-challenge\/confirm/)
  assert.match(entry, /TELEGRAM_HEALTH_CRON = '\*\/5 \* \* \* \*'/)
  assert.match(entry, /runWithTelegramWebhookAuthCircuitBreaker\(/)
  assert.match(entry, /\(\) => ensureTelegramWebhook\(env\)/)
  assert.match(entry, /\{ force: true \}/)
  assert.match(entry, /telegram-webhook-self-heal\.mjs/)
  assert.match(entry, /X-OTYA-Internal-Secret/)
  assert.match(entry, /X-OTYA-Admin-Action/)
})

test('O owner Telegram publishing actions use the OEnd gateway', () => {
  const actions = read('ai-worker/src/owner-actions.mjs')
  assert.match(actions, /OTYA_CORE_URL = 'https:\/\/otya\.site'/)
  assert.match(actions, /\/api\/admin\/telegram\/test/)
  assert.match(actions, /X-OTYA-Internal-Secret/)
  assert.match(actions, /X-OTYA-Admin-Action/)
  assert.doesNotMatch(actions, /api\.telegram\.org\/bot/)
  assert.doesNotMatch(actions, /env\.TELEGRAM_BOT_TOKEN/)
})

test('OEnd is the sole Telegram transport credential owner in production', () => {
  const endConfig = read('wrangler.toml')
  const oConfig = read('ai-worker/wrangler.toml')
  const oEntry = read('ai-worker/src/scheduled-entry.mjs')
  const deploy = read('.github/workflows/deploy.yml')
  assert.match(endConfig, /binding\s*=\s*"TELEGRAM_BOT_TOKEN"/)
  assert.match(endConfig, /binding\s*=\s*"TELEGRAM_WEBHOOK_SECRET"/)
  assert.doesNotMatch(oConfig, /binding\s*=\s*"TELEGRAM_BOT_TOKEN"/)
  assert.doesNotMatch(oConfig, /binding\s*=\s*"TELEGRAM_WEBHOOK_SECRET"/)
  assert.match(oEntry, /Telegram transport is owned by OEnd/)
  assert.doesNotMatch(deploy, /secrets\.TELEGRAM_BOT_TOKEN/)
  assert.doesNotMatch(deploy, /secrets\.TELEGRAM_WEBHOOK_SECRET/)
  assert.doesNotMatch(deploy, /wrangler secret put TELEGRAM_BOT_TOKEN/)
  assert.doesNotMatch(deploy, /secrets\\.TELEGRAM_LOGIN_CLIENT_ID|secrets\\.TELEGRAM_LOGIN_CLIENT_SECRET|secrets\\.TELEGRAM_GATEWAY_TOKEN/)
  assert.doesNotMatch(deploy, /wrangler secret put TELEGRAM_LOGIN_CLIENT_ID|wrangler secret put TELEGRAM_LOGIN_CLIENT_SECRET|wrangler secret put TELEGRAM_GATEWAY_TOKEN/)
  assert.match(deploy, /for legacy_name in TELEGRAM_LOGIN_CLIENT_ID TELEGRAM_LOGIN_CLIENT_SECRET/)
  assert.match(deploy, /OTYA_ACCOUNT_ENCRYPTION_KEY/)
})

test('O console checks Telegram webhook status without depending on AI readiness', () => {
  const consoleTools = read('ai-worker/src/console-tools.mjs')
  assert.match(consoleTools, /OEND_URL = 'https:\/\/otya\.site'/)
  assert.match(consoleTools, /\/api\/telegram\/status/)
  assert.match(consoleTools, /telegram\.connected \? 'connected'/)
  assert.doesNotMatch(consoleTools, /ai_service_ready|ai_ready/)
  assert.doesNotMatch(consoleTools, /env\.TELEGRAM_BOT_TOKEN|env\.TELEGRAM_WEBHOOK_SECRET/)
})

test('Telegram API failures expose only HTTP status and numeric API error code', () => {
  const client = read('src/lib/telegram-bot.mjs')
  assert.match(client, /Number\.isSafeInteger\(data\?\.error_code\)/)
  assert.ok(client.includes('HTTP ${response.status}, API error ${errorCode}'))
  assert.doesNotMatch(client, /data\?\.description/)
})
