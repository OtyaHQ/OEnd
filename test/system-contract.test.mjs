import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Admin browser session stays cookie-based and URL-safe', () => {
  const source = read('src/lib/admin_auth.ts')
  assert.match(source, /HttpOnly/)
  assert.match(source, /Secure/)
  assert.match(source, /SameSite=Strict/)
  assert.match(source, /Max-Age=/)
  assert.doesNotMatch(source, /searchParams\.get\([^)]*token/i)
  assert.doesNotMatch(source, /queryParameters[^\n]*token/i)
})

test('Interactive admin APIs require the elevated MFA session', () => {
  const routes = [
    'src/app/api/admin/stats/route.ts',
    'src/app/api/admin/themes/route.ts',
    'src/app/api/admin/crashes/route.ts',
    'src/app/api/admin/feedback/route.ts',
    'src/app/api/admin/release/route.ts',
    'src/app/api/admin/app-config/route.ts',
    'src/app/api/push/route.ts',
    'src/app/api/notifications/reengage/route.ts',
    'src/app/api/blog/route.ts',
  ]
  for (const path of routes) {
    const source = read(path)
    assert.match(source, /verifyAdminSession/, `${path} must verify the elevated admin session`)
    assert.doesNotMatch(source, /isAdminAuthorized/, `${path} must not use legacy compatibility auth`)
    assert.doesNotMatch(source, /ADMIN_TOKEN/, `${path} must not accept ADMIN_TOKEN directly`)
  }
})

test('Worker-level admin AI and release workflow require elevated admin verification', () => {
  const source = read('src/entrypoint.mjs')
  assert.match(source, /hasElevatedAdminSession/)
  assert.match(source, /Elevated administrator verification required/)
  assert.match(source, /ACCESS_COOKIE = '__Host-otya_access'/)
  assert.match(source, /ADMIN_COOKIE = '__Host-otya_admin_session'/)
  assert.doesNotMatch(source, /ACCESS_COOKIE = '__Secure-otya_access'/)
  assert.match(source, /authorizeReleaseWorkflow/)
})

test('browser auth and elevated admin sessions use host-only cookies', () => {
  const admin = read('src/lib/admin_auth.ts')
  const adminRoute = read('src/app/api/admin/session/route.ts')
  const accountProxy = read('src/app/api/account-session/[...path]/route.ts')
  const opointProxy = read('src/app/api/opoint/[...path]/route.ts')

  assert.match(admin, /COOKIE_NAME = '__Host-otya_admin_session'/)
  assert.match(admin, /ACCOUNT_ACCESS_COOKIE = '__Host-otya_access'/)
  assert.match(adminRoute, /ACCESS_COOKIE = '__Host-otya_access'/)
  assert.match(adminRoute, /isAllowedSameOriginBrowserRequest/)
  for (const source of [accountProxy, opointProxy]) {
    assert.match(source, /ACCESS_COOKIE = '__Host-otya_access'/)
    assert.match(source, /REFRESH_COOKIE = '__Host-otya_refresh'/)
    assert.doesNotMatch(source, /domain: COOKIE_DOMAIN/)
  }
})

test('legacy domain-wide session cookies are only expired and never authenticated', () => {
  const accountProxy = read('src/app/api/account-session/[...path]/route.ts')
  const accountProbe = read('src/app/api/account-session/session/route.ts')
  const opointProxy = read('src/app/api/opoint/[...path]/route.ts')

  for (const source of [accountProxy, accountProbe, opointProxy]) {
    assert.match(source, /LEGACY_ACCESS_COOKIE = '__Secure-otya_access'/)
    assert.match(source, /LEGACY_REFRESH_COOKIE = '__Secure-otya_refresh'/)
    assert.match(source, /clearLegacySessionCookies/)
    assert.doesNotMatch(source, /cookies\\.get\\(LEGACY_ACCESS_COOKIE/)
    assert.doesNotMatch(source, /cookies\\.get\\(LEGACY_REFRESH_COOKIE/)
  }
  assert.match(accountProxy, /const ACCESS_COOKIE = '__Host-otya_access'/)
  assert.match(accountProbe, /const REFRESH_COOKIE = '__Host-otya_refresh'/)
  assert.match(opointProxy, /const ACCESS_COOKIE = '__Host-otya_access'/)
})

test('host-only browser session documentation describes one-time reauthentication', () => {
  const docs = read('docs/architecture/HOST_ONLY_BROWSER_SESSIONS.md')
  assert.match(docs, /One OID account, separate host sessions/)
  assert.match(docs, /__Host-otya_access/)
  assert.match(docs, /no `Domain` attribute/)
  assert.match(docs, /signs in again on each web host/)
})

test('Admin MFA OTPs are format-checked, single-use, and hashed at rest', () => {
  const source = read('auth-worker/src/admin-mfa.ts')
  assert.match(source, /\^\[A-Z\]\[0-9\]\{4\}\$/)
  assert.match(source, /crypto\.subtle\.digest\('SHA-256'/)
  assert.match(source, /otpDigest\(user\.id, otp\)/)
  assert.match(source, /timingSafeEqual\(suppliedDigest, storedDigest\)/)
  assert.match(source, /delete\(`admin_mfa_otp:\$\{user\.id\}`\)/)
  assert.doesNotMatch(source, /put\(`admin_mfa_otp:\$\{user\.id\}`, otp,/)
})

test('Admin owner step-up requires email OTP plus enrolled authenticator TOTP', () => {
  const worker = read('auth-worker/src/admin-mfa.ts')
  const page = read('src/app/admin/page.tsx')
  const session = read('src/app/api/admin/session/route.ts')
  const signIn = read('src/app/sign-in/page.tsx')
  assert.match(worker, /verifySecondFactor/)
  assert.match(worker, /auth\/admin\/verify-totp/)
  assert.match(worker, /admin_mfa_totp_pending/)
  assert.match(worker, /recovery_code/)
  assert.doesNotMatch(worker, /telegram-challenge|admin_mfa_telegram|Telegram/)
  assert.match(worker, /Number\(user\.is_verified\) !== 1/)
  assert.match(page, /verify-totp/)
  assert.match(session, /action === 'verify-totp'/)
  assert.match(signIn, /owner-totp/)
  assert.match(signIn, /action: 'verify-totp'/)
})


test('Production account OTPs are purpose-bound, protected at rest, and single-use', () => {
  const source = read('auth-worker/src/secure-otp.ts')
  const entry = read('auth-worker/src/production-entrypoint.ts')
  const email = read('auth-worker/src/production-email.ts')

  assert.match(source, /HMAC/)
  assert.match(source, /hmac-sha256:/)
  assert.match(source, /otya-otp:\$\{purpose\}:\$\{subject\}:\$\{normalized\}/)
  assert.match(source, /\^\[A-Z\]\[0-9\]\{4\}\$/)
  assert.match(source, /delete\(`otp:\$\{email\}`\)/)
  assert.match(source, /delete\(`verify_otp:\$\{user\.id\}`\)/)
  assert.match(source, /revokeRefreshTokens\(env, user\.id\)/)
  assert.match(entry, /handleSecureOtpRoute\(request, env\)/)
  assert.match(entry, /deliverRegistrationEmails\(response, env\)/)
  assert.doesNotMatch(entry, /hardenRegistrationVerification/)
  assert.match(email, /Registration owns exactly one automatic email/)
  assert.match(email, /Only the newest verification code will work/)
  assert.doesNotMatch(email, /subject: 'Welcome to Otya'/)
})

test('Otya one-time codes and public IDs use unbiased random allocation', () => {
  const crypto = read('auth-worker/src/crypto.ts')
  const db = read('auth-worker/src/db.ts')

  assert.match(crypto, /randomBelow/)
  assert.match(crypto, /randomBelow\(10_000\)/)
  assert.doesNotMatch(crypto, /%\s*10000/)

  assert.ok(db.includes("randomBelow(100_000)"))
  assert.ok(db.includes("`3id${randomBelow(100_000)"))
  assert.doesNotMatch(db, /\)\s*%\s*100000000/)
  assert.match(db, /CREATE UNIQUE INDEX IF NOT EXISTS idx_users_otya_id/)
})

test('Otya public ID allocation retries collisions without exposing the internal UUID', () => {
  const db = read('auth-worker/src/db.ts')
  const account = read('src/app/account/page.tsx')

  assert.match(db, /for \(let attempt = 0; attempt < 16; attempt\+\+\)/)
  assert.match(db, /isUniqueConstraintError/)
  assert.match(account, /otya_id/)
  assert.doesNotMatch(account, /label=["']Account ID["'][^\n]*user\.id/)
})

test('Production auth responses normalize the immutable public Otya ID before writing security evidence', () => {
  const source = read('auth-worker/src/production-entrypoint.ts')
  assert.match(source, /normalizeAccountResponse/)
  assert.match(source, /SELECT otya_id FROM users WHERE id = \? LIMIT 1/)
  assert.match(source, /user: \{ \.\.\.account, otya_id: row\.otya_id \}/)
  assert.match(source, /const normalized = await normalizeAccountResponse\(response, env\)/)
  assert.match(source, /return audited\(request, normalized, env\)/)
  assert.match(source, /withAuthSecurityEvent/)
})

test('O is configured as a private owner-only AI product', () => {
  const config = read('ai-worker/wrangler.toml')
  const worker = read('ai-worker/src/scheduled-entry.mjs')
  const backend = read('src/entrypoint.mjs')

  assert.match(config, /OWNER_ONLY = "true"/)
  assert.match(config, /PUBLIC_CHAT_ENABLED = "false"/)
  assert.match(config, /APP_NAME = "O"/)
  assert.match(config, /OTYA_AI_MODEL =/)
  assert.match(config, /OTYA_REPORT_MODEL =/)
  assert.doesNotMatch(config, /AI_PUBLIC_MODELS|AI_GUEST_MODEL|AI_DEFAULT_MODEL/)
  assert.match(worker, /env\.OTYA_AI_MODEL/)
  assert.match(worker, /env\.OTYA_REPORT_MODEL/)
  assert.match(worker, /ownerAgentFetch/)
  assert.match(worker, /export \{ OtyaOwnerAgent \}/)
  assert.doesNotMatch(worker, /handlePublicChat|handlePublicChatStream/)
  assert.match(backend, /error:'owner_only'/)
  assert.match(backend, /O is a private owner workspace/)
})

test('O does not expose public chat model catalogs or guest conversation routes', () => {
  const config = read('ai-worker/wrangler.toml')
  const worker = read('ai-worker/src/index.mjs')
  const backend = read('src/entrypoint.mjs')

  assert.doesNotMatch(config, /AI_PUBLIC_MODELS|AI_GUEST_MODEL|AI_DEFAULT_MODEL/)
  assert.doesNotMatch(worker, /handlePublicChat|handlePublicChatStream/)
  assert.match(backend, /url\.pathname\.startsWith\('\/api\/ai\/chat'\)/)
  assert.match(backend, /error:'owner_only'/)
})

test('Online Music is retired across the canonical control plane', () => {
  const clientConfig = read('src/lib/client_config.ts')
  const appConfig = read('src/app/api/app-config/route.ts')
  const musicPage = read('src/app/music/page.tsx')

  assert.doesNotMatch(clientConfig, /'onlineMusic'/)
  assert.doesNotMatch(appConfig, /onlineMusic:\s*true/)
  assert.match(appConfig, /providerPriority:\s*\['local',\s*'help'\]/)
  assert.doesNotMatch(appConfig, /'online-music'/)
  assert.match(appConfig, /delete features\.onlineMusic/)
  assert.match(appConfig, /config = enforceProductScope\(config\)/)
  assert.match(appConfig, /ai:\s*'https:\/\/otya\.site\/support'/)
  assert.match(appConfig, /aiAssistant:\s*false/)
  assert.match(appConfig, /scope:\s*'support-only'/)
  assert.doesNotMatch(appConfig, /action:\s*'\/myspace'/)
  assert.match(musicPage, /No (?:built-in )?online music catalog/i)
  assert.doesNotMatch(musicPage, /api\/music\/jamendo|streamUrl|<audio/i)
})

test('retired Jamendo provider routes stay physically absent', () => {
  for (const path of [
    'src/app/api/music/jamendo/route.ts',
    'src/app/api/music/jamendo/status/route.ts',
    'src/app/api/music/jamendo/download/[id]/route.ts',
    'src/app/api/music/jamendo/oauth/start/route.ts',
    'src/app/api/music/jamendo/oauth/callback/route.ts',
  ]) {
    assert.equal(existsSync(new URL(`../${path}`, import.meta.url)), false, `${path} must stay removed`)
  }
})

test('Telegram private chats are announcement-only and never invoke AI or media providers', () => {
  const telegram = read('src/lib/telegram-bot.mjs')
  assert.match(telegram, /announcements, release posts and event notifications only/i)
  assert.match(telegram, /Follow @otyaplayer/)
  assert.doesNotMatch(telegram, /askO\(|askNext\(|AI_SUPPORT|Search OTYA music for:|streamUrl|MINI_APP_URL|web_app:/)
})
test('public website footer links to the four official Otya social profiles safely', () => {
  const footer = read('src/components/SiteFooter.tsx')
  assert.ok(footer.includes('aria-label="Official Otya social channels"'))
  assert.ok(footer.includes('https://www.tiktok.com/@otyahq'))
  assert.ok(footer.includes('https://www.youtube.com/@otyahq'))
  assert.ok(footer.includes('https://www.instagram.com/otyahq/'))
  assert.ok(footer.includes('https://x.com/otyahq'))
  assert.ok(footer.includes('target="_blank" rel="noopener noreferrer"'))

  const layout = read('src/app/layout.tsx')
  assert.ok(layout.includes("site: '@otyahq'"))
  assert.ok(layout.includes("creator: '@otyahq'"))
  assert.ok(layout.includes('sameAs: ['))
  assert.ok(layout.includes('https://www.tiktok.com/@otyahq'))
  assert.ok(layout.includes('https://www.youtube.com/@otyahq'))
  assert.ok(layout.includes('https://www.instagram.com/otyahq/'))
  assert.ok(layout.includes('https://x.com/otyahq'))
})
