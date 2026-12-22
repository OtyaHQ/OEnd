import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Turnstile verification stays server-side, bounded, same-host and fail-closed', () => {
  const helper = read('src/lib/turnstile.ts')
  const publicConfig = read('src/app/api/security/turnstile/config/route.ts')

  assert.match(helper, /TURNSTILE_SECRET_KEY/)
  assert.match(helper, /TURNSTILE_SITE_KEY/)
  assert.match(helper, /https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/siteverify/)
  assert.match(helper, /CF-Connecting-IP/)
  assert.match(helper, /TURNSTILE_VERIFY_TIMEOUT_MS = 8000/)
  assert.match(helper, /signal: AbortSignal\.timeout\(TURNSTILE_VERIFY_TIMEOUT_MS\)/)
  assert.match(helper, /request\.nextUrl\.hostname/)
  assert.match(helper, /result\.hostname/)
  assert.match(helper, /verifiedHostname !== expectedHostname/)
  assert.match(helper, /TURNSTILE_REQUIRED/)
  assert.match(helper, /TURNSTILE_UNAVAILABLE/)
  assert.match(helper, /TURNSTILE_INVALID/)

  assert.match(publicConfig, /getTurnstilePublicConfig/)
  assert.match(publicConfig, /'Cache-Control': 'no-store'/)
  assert.doesNotMatch(publicConfig, /TURNSTILE_SECRET_KEY/)
})


test('core deploy provisions the server-only Turnstile secret without exposing it', () => {
  const deploy = read('.github/workflows/deploy.yml')

  assert.match(deploy, /TURNSTILE_SECRET_KEY: \$\{\{ secrets\.TURNSTILE_SECRET_KEY \}\}/)
  assert.match(deploy, /printf '%s' "\$TURNSTILE_SECRET_KEY" \| npx wrangler secret put TURNSTILE_SECRET_KEY/)
  assert.doesNotMatch(deploy, /TURNSTILE_SECRET_KEY:\\s+[^$\\n][^\\n]*/)
})

test('public browser authentication is protected without changing authenticated account actions', () => {
  const accountProxy = read('src/app/api/account-session/[...path]/route.ts')

  for (const route of ['login', 'register', 'google', 'forgot-password', 'reset-password', 'login/otp/request', 'login/otp/verify']) {
    assert.match(accountProxy, new RegExp(`['\"]${route}['\"]`), `${route} must stay Turnstile protected`)
  }
  assert.match(accountProxy, /verifyTurnstileToken\(body\.turnstile_token, request\)/)
  assert.match(accountProxy, /delete body\.turnstile_token/)
  assert.doesNotMatch(accountProxy, /TURNSTILE_PROTECTED_AUTH[\s\S]{0,300}verify-email/)
  assert.doesNotMatch(accountProxy, /TURNSTILE_PROTECTED_AUTH[\s\S]{0,300}account/)
})

test('email/password and Google sign-in retain fresh Turnstile protection; Telegram authentication is disabled', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  const challenge = read('src/components/TurnstileChallenge.tsx')
  const telegramProxy = read('src/app/api/auth/telegram/[...path]/route.ts')

  assert.match(signIn, /TurnstileChallenge/)
  assert.match(signIn, /turnstile_token: securityToken/)
  assert.match(signIn, /resetSecurityChallenge/)

  assert.match(challenge, /api\/security\/turnstile\/config/)
  assert.match(challenge, /challenges\.cloudflare\.com\/turnstile\/v0\/api\.js\?render=explicit/)
  assert.match(challenge, /Security check/)
  assert.match(challenge, /Try security check again/)
  assert.match(challenge, /role="alert"/)
  assert.doesNotMatch(challenge, /Cloudflare protection/)
  assert.doesNotMatch(signIn, /Complete the Cloudflare security check/)

  assert.doesNotMatch(signIn, /startTelegram\(\)/)
  assert.doesNotMatch(signIn, /\/api\/auth\/telegram\/start\?mode=login/)
  assert.match(signIn, /owner-totp/)
  assert.doesNotMatch(telegramProxy, /mode=login|verifyTurnstileToken/)
  assert.match(telegramProxy, /TELEGRAM_AUTH_DISABLED/) 
  assert.match(telegramProxy, /status:\s*410/) 
  assert.doesNotMatch(telegramProxy, /request\.cookies\.get|AUTH_PREFIX|getCloudflareContext/)
})

test('website brand tokens match the approved Otya cyan and blue identity', () => {
  const css = read('src/app/brand-overrides.css')

  for (const color of ['#00BDEB', '#1677FF', '#08265C', '#050812', '#0A1020', '#10182A', '#213454', '#F7FAFF']) {
    assert.match(css, new RegExp(color.replace('#', '\\#'), 'i'), `${color} must remain in the canonical website palette`)
  }
  assert.match(css, /\.cosmos-button,[\s\S]*?background: var\(--otya-action-blue\) !important/)
  assert.doesNotMatch(css, /--otya-red:/)
  assert.doesNotMatch(css, /--otya-yellow:/)
  assert.doesNotMatch(css, /#2979FF/i)
  assert.doesNotMatch(css, /#FFD60A/i)
})

test('website, install surfaces and build pipeline use one Otya mark and name', () => {
  const component = read('src/components/OtyaBrandMark.tsx')
  const sync = read('scripts/sync-brand-assets.mjs')
  const manifest = JSON.parse(read('public/manifest.json'))
  const brandReadme = read('public/brand/README.md')
  const layout = read('src/app/layout.tsx')

  assert.match(component, /src=\{product === 'omy-play' \? '\/otya-product-omy-play\.webp' : '\/otya-app-icon\.webp'\}/)
  assert.match(sync, /assets\.otya\.site\/brand\/otya\/v4\/otya-master-icon-512\.webp/)
  assert.match(sync, /target: 'public\/otya-app-icon\.webp'/)
  assert.match(sync, /sha256: '[a-f0-9]{64}'/)
  assert.equal(manifest.name, 'Otya')
  assert.equal(manifest.short_name, 'Otya')
  assert.match(manifest.description, /One ecosystem\. Endless possibilities\./i)
  assert.match(brandReadme, /^# Otya Brand Templates/m)
  assert.doesNotMatch(brandReadme, /^# OTYA/m)
  assert.match(layout, /name: 'Otya'/)
  const company = read('src/app/company/page.tsx')
  assert.match(company, /Otya Holdings Limited is the intended parent entity/)
  assert.match(company, /registration process/)
  assert.doesNotMatch(layout, /Otya Transfer|Watch Together/)
  assert.match(read('src/app/omy-play/page.tsx'), /retirement notice/)
  assert.doesNotMatch(component, /otya-mark-current\.png/)
})


test('public Omy Play downloads do not load or require Turnstile', () => {
  const download = read('src/app/download/omy-play/DownloadButtons.tsx')

  assert.match(download, /window\.location\.assign\(urlFor\(targetAbi\)\)/)
  assert.doesNotMatch(download, /turnstile/i)
  assert.doesNotMatch(download, /api\/download\/verify/)
})

test('appearance control stays in existing website and Space chrome, outside the auth security logic', () => {
  const layout = read('src/app/layout.tsx')
  const navigation = read('src/components/SiteNav.tsx')
  const space = read('src/components/OtyaSpaceChrome.tsx')
  const signIn = read('src/app/sign-in/page.tsx')
  assert.doesNotMatch(layout, /<ThemeControl/)
  for (const shell of [navigation, space, signIn]) assert.match(shell, /<ThemeControl compact/)
  assert.match(signIn, /<TurnstileChallenge/)
})
