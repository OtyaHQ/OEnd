import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Telegram identity services are not wired into the production OID runtime', () => {
  const wrapper = read('auth-worker/src/production-entrypoint-miniapp.ts')
  const production = read('auth-worker/src/production-entrypoint.ts')
  const entry = read('auth-worker/src/entrypoint.ts')
  const proxy = read('src/app/api/auth/telegram/[...path]/route.ts')
  const wrangler = read('auth-worker/wrangler.toml')
  assert.match(wrapper, /createRefreshSafeKv/)
  assert.match(wrapper, /return worker\.fetch\(request, authEnv\)/)
  assert.doesNotMatch(wrapper + production + entry, /handleTelegramLogin|handleTelegramMiniApp/)
  assert.match(production, /TELEGRAM_AUTH_DISABLED/)
  assert.match(proxy, /status:\s*410/)
  assert.match(proxy, /TELEGRAM_AUTH_DISABLED/)
  assert.doesNotMatch(wrangler, /TELEGRAM_LOGIN_CLIENT_ID|TELEGRAM_LOGIN_CLIENT_SECRET|TELEGRAM_LOGIN_REDIRECT_URI|TELEGRAM_MINIAPP_BOT_TOKEN/)
})

test('Otya sign-in and account pages provide no Telegram account option', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  const methods = read('src/app/account/sign-in-methods/page.tsx')
  const loginPage = read('src/app/telegram-login/page.tsx')
  const retiredMiniApp = read('src/app/telegram/page.tsx')
  assert.doesNotMatch(signIn, /Telegram|telegram|owner-telegram|startOwnerTelegram/)
  assert.doesNotMatch(methods, /Connect Telegram|telegram\/start|provider === 'telegram'/)
  assert.match(loginPage, /Telegram is no longer an account sign-in/)
  assert.match(retiredMiniApp, /redirect\('https:\/\/otya\.site\/'\)/)
})

test('Telegram API endpoints fail closed instead of proxying auth callbacks', () => {
  const proxy = read('src/app/api/auth/telegram/[...path]/route.ts')
  assert.match(proxy, /TELEGRAM_AUTH_DISABLED/)
  assert.match(proxy, /status:\s*410/)
  assert.doesNotMatch(proxy, /getCloudflareContext|AUTH_PREFIX|PUBLIC_PREFIX|telegram_login/)
})
