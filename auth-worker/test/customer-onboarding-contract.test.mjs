import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const phone = readFileSync(new URL('../src/secure-phone.ts', import.meta.url), 'utf8')
test('customer phone onboarding is separate, feature-gated and identity-bound', () => {
  assert.match(phone, /CLIENT_PHONE_ONBOARDING_ENABLED === true/)
  assert.match(phone, /EGOSMS_ENABLED === true/)
  assert.match(phone, /if \(!emailVerified\) return json/)
  assert.match(phone, /const user = await userForRequest\(request, env\)/)
  assert.match(phone, /ready: emailVerified && phoneVerified/)
  assert.match(phone, /readBoundedJsonObject\(request, 2048\)/)
  assert.doesNotMatch(phone, /request\.arrayBuffer\(\)/)
  assert.match(phone, /'\/auth\/client\/phone\/request', '\/auth\/phone\/request'/)
  assert.match(phone, /const publicPaths = new Set\(\['\/auth\/phone\/request', '\/auth\/phone\/verify'\]\)/)
  assert.match(phone, /OPOINT_PHONE_SERVICE_TOKEN/)
})
