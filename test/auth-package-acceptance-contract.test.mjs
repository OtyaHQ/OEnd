import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('browser auth defaults to OTYA Space and only accepts safe same-site return paths', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  assert.match(signIn, /DEFAULT_AFTER_AUTH = 'https:\/\/space\.otya\.site\/'/)
  assert.match(signIn, /requested\.startsWith\('\/'\)/)
  assert.match(signIn, /!requested\.startsWith\('\/\/'\)/)
  assert.match(signIn, /!requested\.includes\('\\\\'\)/)
  assert.match(signIn, /window\.location\.replace\(afterAuthDestination\(\)\)/)
})

test('Telegram is a notification destination and never a sign-in or OTP provider', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  const methods = read('src/app/account/sign-in-methods/page.tsx')
  assert.doesNotMatch(signIn, /\/api\/auth\/telegram\/start|owner-telegram|owner=verified/)
  assert.doesNotMatch(signIn, /startTelegram|owner-telegram|telegram\/start/)
  assert.match(methods, /Connect Telegram notifications/)\n  assert.match(methods, /notification destination only/)\n  assert.match(methods, /cannot sign in, receive OTP codes or recover your account/)
})

test('provider-created accounts receive clear mobile sign-in guidance', () => {
  const signIn = read('src/app/sign-in/page.tsx')
  assert.match(signIn, /Google if this account is connected to Google/)
  assert.match(signIn, /Telegram can be connected separately as an optional notification channel/)
  assert.match(signIn, /It cannot sign in or deliver verification codes/)
  assert.match(signIn, /type: 'standard'/)
  assert.match(signIn, /shape: 'pill'/)
  assert.doesNotMatch(signIn, /startTelegram/)
})

test('admin uses unified OTYA identity but keeps separate elevated MFA', () => {
  const admin = read('src/lib/admin_auth.ts')
  const session = read('src/app/api/admin/session/route.ts')
  assert.match(admin, /ACCOUNT_ACCESS_COOKIE = '__Secure-otya_access'/)
  assert.match(admin, /COOKIE_NAME = 'otya_admin_session'/)
  assert.match(session, /\/auth\/admin\/start/)
  assert.match(session, /\/auth\/admin\/verify-otp/)
  assert.match(session, /\/auth\/admin\/consume/)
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
