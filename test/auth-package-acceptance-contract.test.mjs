import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { safeAfterAuthPath } from '../src/lib/route-input.mjs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('browser auth defaults to OTYA Space and only accepts safe same-site return paths', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  assert.match(signIn, /DEFAULT_AFTER_AUTH = 'https:\/\/space\.otya\.site\/'/)
  assert.match(signIn, /safeAfterAuthPath\(requested, window\.location\.origin\) \?\? DEFAULT_AFTER_AUTH/)
  assert.equal(safeAfterAuthPath('/account', 'https://otya.site'), '/account')
  for (const route of ['//other.example', '/\\other.example', '/\t/other.example']) assert.equal(safeAfterAuthPath(route, 'https://otya.site'), null)
  assert.match(signIn, /window\.location\.replace\(afterAuthDestination\(\)\)/)
})

test('Telegram is not an OTYA identity provider or sign-in option', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  const methods = read('src/app/account/sign-in-methods/page.tsx')
  assert.doesNotMatch(signIn, /\/api\/auth\/telegram\/start\?mode=login/)
  assert.doesNotMatch(signIn, /startTelegram/)
  assert.doesNotMatch(methods, /Connect Telegram|telegram\/start|provider === 'telegram'/)
})

test('provider-created accounts receive clear mobile sign-in guidance', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  assert.match(signIn, /Google if this account is connected to Google/)
  assert.doesNotMatch(signIn, /Telegram|telegram|startTelegram/)
  assert.match(signIn, /type: 'standard'/)
  assert.match(signIn, /shape: 'pill'/)
  assert.doesNotMatch(signIn, /startTelegram/)
})

test('admin uses unified OTYA identity but keeps separate elevated MFA', () => {
  const admin = read('src/lib/admin_auth.ts')
  const session = read('src/app/api/admin/session/route.ts')
  assert.match(admin, /ACCOUNT_ACCESS_COOKIE = '__Host-otya_access'/)
  assert.match(admin, /COOKIE_NAME = '__Host-otya_admin_session'/)
  assert.match(session, /\/auth\/admin\/start/)
  assert.match(session, /\/auth\/admin\/verify-otp/)
  assert.match(session, /\/auth\/admin\/consume/)
  assert.match(session, /isAllowedSameOriginBrowserRequest/)
})


test('Otya Account web sign-in offers passwordless email codes and keeps existing MFA', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  const proxy = read('src/app/api/account-session/[...path]/route.ts')
  assert.match(signIn, /Email me a sign-in code/)
  assert.match(signIn, /disabled=\{mode === 'twofactor' \|\| mode === 'reset' \|\| mode === 'verify' \|\| mode === 'email-otp'\}/)
  assert.match(signIn, /authFetch\('login\/otp\/request'/)
  assert.match(signIn, /authFetch\('login\/otp\/verify'/)
  assert.match(signIn, /totp_code: secondFactor\.trim\(\)/)
  assert.match(signIn, /recovery_code: secondFactor\.trim\(\)/)
  assert.match(signIn, /TWO_FACTOR_REQUIRED/)
  assert.match(signIn, /TWO_FACTOR_UNAVAILABLE/)
  assert.match(proxy, /'login\/otp\/request'/)
  assert.match(proxy, /'login\/otp\/verify'/)
  assert.match(proxy, /const sessionCreatingEntry = \['login', 'register', 'google', 'login\/otp\/verify'\]/)
  assert.match(proxy, /setSessionCookies\(response, accessToken, refreshToken\)/)
})
