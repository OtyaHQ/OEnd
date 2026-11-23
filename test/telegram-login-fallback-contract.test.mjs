import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const wrapper = read('auth-worker/src/production-entrypoint-miniapp.ts')
const telegram = read('auth-worker/src/telegram-login.ts')
const miniAuth = read('auth-worker/src/telegram-miniapp.ts')
const proxy = read('src/app/api/auth/telegram/[...path]/route.ts')
const config = read('next.config.mjs')
const router = read('src/production-router.mjs')
const wrangler = read('auth-worker/wrangler.toml')

test('Telegram is not wired as a primary Otya login or OTP provider', () => {
  assert.match(wrapper, /handleTelegramMiniApp/)
  assert.doesNotMatch(wrapper, /handleTelegramPrimaryLogin/)
  assert.match(wrapper, /createRefreshSafeKv/)
  assert.match(wrapper, /AUTH_KV: createRefreshSafeKv\(rawEnv\.AUTH_KV\)/)
  assert.match(wrapper, /return worker\.fetch\(request, authEnv\)/)
  assert.match(telegram, /telegramSignInDisabled/)
  assert.match(telegram, /url\.searchParams\.get\('mode'\) === 'login'/)
  assert.doesNotMatch(telegram, /issueBrowserTokens|generateRefreshToken|signJwt\(/)
})

test('new Telegram sign-in requests and legacy callback states fail closed', () => {
  const startGuard = telegram.indexOf("if (isStart && url.searchParams.get('mode') === 'login') return telegramSignInDisabled()")
  const providerSetup = telegram.indexOf('const oidcConfigured')
  assert.notEqual(startGuard, -1)
  assert.ok(startGuard < providerSetup, 'login modes must be rejected before provider setup or state creation')
  assert.match(telegram, /requested && requested !== 'link'\) return telegramSignInDisabled\(\)/)\n  assert.match(telegram, /const mode: TelegramMode = 'link'/)\n  assert.match(telegram, /if \(stored\.mode !== 'link' \|\| !stored\.userId\) return telegramSignInDisabled\(\)/)\n  assert.doesNotMatch(telegram, /requested === 'admin'|const mode: TelegramMode = 'login'|phone_number|scope', 'openid profile phone'/)
  assert.match(telegram, /TELEGRAM_SIGN_IN_DISABLED/)
})

test('Telegram Mini App requires an existing Otya session and only links a notification destination', () => {
  assert.match(miniAuth, /currentUserId\(request, env\)/)
  assert.match(miniAuth, /OTYA_ACCOUNT_REQUIRED/)\n  assert.match(miniAuth, /notification_channel: 'telegram'/)\n  assert.match(miniAuth, /session_validated: true/)\n  assert.doesNotMatch(miniAuth, /authenticated: true/)
  assert.match(miniAuth, /INSERT INTO linked_identities/)
  assert.doesNotMatch(miniAuth, /createOrGetTelegramUser|created_or_logged_in|generateRefreshToken|signJwt\(|issueSession/)
  assert.match(miniAuth, /TELEGRAM_ALREADY_LINKED/)
  assert.match(proxy, /withoutTokens\(data\)/)
  assert.doesNotMatch(proxy, /REFRESH_COOKIE|REFRESH_MAX_AGE|response\.cookies\.set\(ACCESS_COOKIE/)
})

test('Telegram notification destination linking cannot move between Otya accounts', () => {
  assert.match(telegram, /const userId = await requireUser\(request, env\)/)
  assert.match(telegram, /existingIdentity\.user_id !== userId/)
  assert.match(miniAuth, /identity\.user_id !== userId/)
  assert.match(miniAuth, /conflicting\.provider_subject !== providerSubject/)
})

test('Google and Telegram origins remain constrained around generated OpenNext', () => {
  assert.match(config, /https:\/\/accounts\.google\.com/)
  assert.match(config, /https:\/\/telegram\.org/)
  assert.match(config, /frame-ancestors 'none'/)
  assert.match(router, /CANONICAL_CSP/)
  assert.match(router, /import openNextWorker from '\.\.\/\.open-next\/worker\.js'/)
  assert.match(router, /script-src[^\n]*accounts\.google\.com/)
  assert.match(router, /connect-src[^\n]*accounts\.google\.com/)
  assert.match(router, /space\.otya\.site/)
  assert.match(router, /headers\.set\('Content-Security-Policy', CANONICAL_CSP\)/)
  assert.doesNotMatch(router, /unsafe-eval/)\n  assert.doesNotMatch(router, /telegram=verified|otya_admin_return/)
})

test('Telegram bot credentials stay in Cloudflare Secrets Store', () => {
  assert.match(wrangler, /\[\[secrets_store_secrets\]\]/)
  assert.match(wrangler, /binding\s*=\s*"TELEGRAM_MINIAPP_BOT_TOKEN"/)
  assert.match(wrangler, /secret_name\s*=\s*"TELEGRAM_BOT_TOKEN"/)
  assert.equal(existsSync(new URL('../.github/workflows/telegram-auth-secret.yml', import.meta.url)), false)
})
