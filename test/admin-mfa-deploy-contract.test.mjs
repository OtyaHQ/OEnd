import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const pkg = JSON.parse(read('package.json'))
const auth = read('src/lib/admin_auth.ts')
const ensureSecret = read('scripts/ensure-admin-session-secret.mjs')
const verifyLive = read('scripts/verify-admin-mfa.mjs')

test('Admin uses a dedicated session signing secret', () => {
  assert.ok(auth.includes('return text(env.ADMIN_SESSION_SECRET)'))
  assert.doesNotMatch(auth, /otya-admin-session:v1:/)
})

test('core deployment bootstraps and verifies Admin MFA using secret metadata only', () => {
  assert.ok(pkg.scripts.deploy.includes('ensure-admin-session-secret.mjs'))
  assert.ok(pkg.scripts.deploy.includes('verify-admin-mfa.mjs'))
  assert.ok(ensureSecret.includes('randomBytes(48)'))
  assert.ok(ensureSecret.includes('/workers/scripts/oend/settings'))
  assert.ok(ensureSecret.includes('CLOUDFLARE_API_TOKEN'))
  assert.ok(ensureSecret.includes("binding?.name === 'ADMIN_SESSION_SECRET'"))
  assert.ok(ensureSecret.includes('input: `${generated}\\n`,'))
  assert.ok(!ensureSecret.includes("'secret', 'list'"))
  assert.ok(!ensureSecret.includes('console.log(generated)'))
  assert.ok(verifyLive.includes('/api/admin/session'))
  assert.ok(verifyLive.includes('body?.configured === true'))
})
