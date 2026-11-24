import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/app/api/account-session/[...path]/route.ts', import.meta.url), 'utf8')
const session = readFileSync(new URL('../src/app/api/account-session/session/route.ts', import.meta.url), 'utf8')

test('browser account proxy uses host-only cookies and retires shared legacy cookies', () => {
  assert.ok(source.includes('data.sign_in_again === true'))
  assert.ok(source.includes('clearSessionCookies(response)'))
  assert.match(source, /__Host-otya_access/)
  assert.match(source, /__Host-otya_refresh/)
  assert.match(source, /LEGACY_ACCESS_COOKIE = '__Secure-otya_access'/)
  assert.match(source, /LEGACY_REFRESH_COOKIE = '__Secure-otya_refresh'/)
  assert.ok(source.includes("const LEGACY_COOKIE_DOMAIN = '.otya.site'"))
  assert.match(source, /function clearLegacySessionCookies/)
  assert.match(source, /function cookieOptions/)
  assert.match(source, /httpOnly: true/)
  assert.match(source, /secure: true/)
  assert.match(source, /sameSite: 'lax'/)
  const cookieOptions = source.slice(source.indexOf('function cookieOptions'), source.indexOf('function clearLegacySessionCookies'))
  assert.doesNotMatch(cookieOptions, /domain:/)
  assert.doesNotMatch(source, /domain: COOKIE_DOMAIN/)
  assert.match(source, /isAllowedSameOriginBrowserRequest/)
  assert.match(source, /This account-session request must come from the same origin/)
  const originGuard = source.slice(
    source.indexOf('if (!isAllowedSameOriginBrowserRequest'),
    source.indexOf('const auth = await getAuthBinding()', source.indexOf('if (!isAllowedSameOriginBrowserRequest')),
  )
  assert.match(originGuard, /return NextResponse\.json/)
  assert.doesNotMatch(originGuard, /sessionJson|clearLegacySessionCookies/)
})

test('account session probe also uses host-only cookies and exact-origin policy', () => {
  assert.match(session, /__Host-otya_access/)
  assert.match(session, /__Host-otya_refresh/)
  assert.match(session, /isAllowedSameOriginBrowserRequest/)
  assert.match(session, /clearLegacySessionCookies/)
  assert.doesNotMatch(session, /domain: COOKIE_DOMAIN/)
})
