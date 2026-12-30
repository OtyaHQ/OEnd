import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const signIn = read('src/app/sign-in/page.tsx')
const adminLayout = read('src/app/admin/layout.tsx')
const router = read('src/production-router.mjs')
const home = read('src/app/page.tsx')

test('owner factors are resolved by the authenticated Otya sign-in journey', () => {
  assert.match(signIn, /async function routeAuthenticatedSession\(\)/)
  assert.match(signIn, /if \(!isAdminDestination\(destination\)\) \{ openDestination\(\); return true \}/)
  const routing = signIn.slice(signIn.indexOf('async function routeAuthenticatedSession'), signIn.indexOf('async function verifySessionAndOpen'))
  assert.doesNotMatch(routing, /beginOwnerVerification\(/)
  assert.match(signIn, /onClick=\{\(\) => void beginOwnerVerification\(\)\}/)
  assert.match(signIn, /mode === 'owner-otp'/)
  assert.match(signIn, /mode === 'owner-totp'/)
})

test('browser admin routes stay unavailable while their protected backend boundary remains', () => {
  assert.match(router, /pathname === '\/admin'/)
  assert.match(router, /pathname\.startsWith\('\/admin\/'\)/)
  assert.match(adminLayout, /Owner control is in O/)
  assert.doesNotMatch(adminLayout, /ConsoleClient/)
})

test('Otya is the public umbrella brand and the parent entity is clearly pending registration', () => {
  assert.match(home, /Mbirizi, Lwengo · Uganda/)
  assert.match(home, /href="\/apps"[^>]*>App information/)
  assert.doesNotMatch(home, /manage your Otya account|space\.otya\.site/)
  const company = read('src/app/company/page.tsx')
  assert.match(company, /Otya Holdings Limited is the intended parent entity/)
  assert.match(company, /URSB registration process/)
  assert.doesNotMatch(company, /Otya Holdings Limited is the (?:registered|incorporated) company/)
})

test('owner and authenticator enrollment errors do not start another email challenge', () => {
  const worker = read('auth-worker/src/admin-mfa.ts')
  const start = worker.slice(worker.indexOf("if (url.pathname === '/auth/admin/start')"), worker.indexOf("if (url.pathname === '/auth/admin/verify-otp')"))
  assert.ok(start.indexOf('verifySecondFactor(') < start.indexOf('generateOtp()'))
  assert.match(start, /ADMIN_TOTP_SETUP_REQUIRED/)
  assert.match(signIn, /actionInFlight\.current/)
  assert.match(signIn, /emailFactorRequired/)
  assert.match(signIn, /onTokenChange=\{updateSecurityToken\}/)
  const security = read('src/app/account/security/page.tsx')
  assert.match(security, /Status unavailable/)
  assert.match(security, /signInAfterEnrollment/)
})
