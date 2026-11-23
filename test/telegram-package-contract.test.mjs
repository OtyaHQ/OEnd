import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const coreConfig = read('wrangler.toml')
const authConfig = read('auth-worker/wrangler.toml')
const authWrapper = read('auth-worker/src/production-entrypoint-miniapp.ts')
const core = read('src/telegram-entrypoint.mjs')
const bot = read('src/lib/telegram-bot.mjs')
const receiptMigration = read('migrations/0010_telegram_update_receipts.sql')
const proxy = read('src/app/api/auth/telegram/[...path]/route.ts')
const page = read('src/app/telegram/page.tsx')

test('Telegram transport credentials remain in the shared Cloudflare Secrets Store', () => {
  assert.match(coreConfig, /binding\s*=\s*"TELEGRAM_BOT_TOKEN"/)
  assert.match(coreConfig, /binding\s*=\s*"TELEGRAM_WEBHOOK_SECRET"/)
  assert.match(coreConfig, /store_id\s*=\s*"a1df6b906c6e4c1da6e7687330ea0f9c"/)
  assert.match(authConfig, /binding\s*=\s*"ACCOUNT_ENCRYPTION_KEY"/)
  assert.match(authWrapper, /createRefreshSafeKv/)
  assert.doesNotMatch(authConfig, /TELEGRAM_MINIAPP_BOT_TOKEN|TELEGRAM_LOGIN_REDIRECT_URI/)
  assert.match(bot, /binding\.get|typeof binding\.get/)
  assert.doesNotMatch(coreConfig, /TELEGRAM_BOT_TOKEN\s*=\s*"[^"\n]+"/)
})

test('the webhook is secured, deduplicated and used only for notifications', () => {
  assert.match(core, /url\.pathname === '\/api\/telegram\/webhook'/)
  assert.match(core, /url\.pathname === '\/api\/telegram\/status'/)
  assert.match(bot, /X-Telegram-Bot-Api-Secret-Token/)
  assert.match(bot, /constantTimeEqual/)
  assert.match(bot, /INSERT OR IGNORE INTO telegram_update_receipts/)
  assert.match(bot, /finishTelegramUpdate/)
  assert.match(receiptMigration, /update_id INTEGER PRIMARY KEY/)
  assert.match(bot, /ctx\?\.waitUntil/)
  assert.match(bot, /sendOtyaChannelAnnouncement/)
  assert.doesNotMatch(bot, /AI_SUPPORT|askO\(|MINI_APP_URL|web_app:/)
  assert.doesNotMatch(core, /ownerChallengeFromUpdate|telegram-challenge\/confirm/)
  assert.match(core, /TELEGRAM_HEALTH_CRON/)
})

test('bot command and message handling is announcement-only', () => {
  for (const command of ['/start', '/help', '/updates', '/privacy']) assert.match(bot, new RegExp(command.replace('/', '\\/')))
  assert.doesNotMatch(bot, /commandReply[\s\S]*?\/account|commandReply[\s\S]*?\/music/)
  assert.match(bot, /CHANNEL = '@otyaplayer'/)
})

test('Telegram identity routes and Mini App are retired', () => {
  assert.match(proxy, /TELEGRAM_AUTH_DISABLED/)
  assert.match(proxy, /status:\s*410/)
  assert.match(page, /redirect\('https:\/\/otya\.site\/'\)/)
})
