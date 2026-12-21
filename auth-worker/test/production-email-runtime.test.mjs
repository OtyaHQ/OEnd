import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const source = readFileSync(new URL('../src/production-email.ts', import.meta.url), 'utf8')
  .replace("import { generateOtp } from './crypto'", "const generateOtp = () => 'A1234'")
  .replace("import { accountEmailOtpText, issueAccountEmailOtp, type AccountEmailOtpEnv } from './account-email-otp'", "interface AccountEmailOtpEnv { AUTH_JWT_SECRET: string }; const accountEmailOtpText = (_purpose, code) => code; const issueAccountEmailOtp = async (_env, ...args) => { globalThis.__testChallenges.push(args); return _env.allowChallenge !== false }")
  .replace("import { sendResendEmail } from './resend'", "const sendResendEmail = async (key, email) => { globalThis.__testMail.push(email); if (key === 'reject') throw new Error('mock provider rejection'); return 'fixture-id' }")
const { deliverNewDeviceAlert, deliverRegistrationEmails } = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64'))

function fixture(t, values = new Map()) {
  globalThis.__testMail = []
  globalThis.__testChallenges = []
  t.after(() => { delete globalThis.__testMail; delete globalThis.__testChallenges })
  const env = {
    AUTH_JWT_SECRET: 'fixture-secret-'.repeat(4),
    RESEND_API_KEY: 'reject',
    AUTH_KV: { get: async key => values.get(key) ?? null, put: async (key, value) => values.set(key, value), delete: async key => values.delete(key) },
  }
  return { env, values }
}
const response = () => Response.json({ user: { id: 'fixture', email: 'test@example.test' } })

test('a failed registration send retains a keyed and expiring challenge', async t => {
  const { env, values } = fixture(t)
  const writes = []
  env.AUTH_KV.put = async (key, value, options) => { writes.push(options); values.set(key, value) }
  await deliverRegistrationEmails(response(), env)
  assert.deepEqual(globalThis.__testChallenges, [['verify-email', 'fixture', 'test@example.test', 'A1234']])
  assert.deepEqual(writes, [])
  assert.equal(globalThis.__testMail[0].skipTemplate, true)
  assert.match(globalThis.__testMail[0].idempotencyKey, /^otya:registration-verification:/)
})

test('failed new-network alert preserves prior state; success migrates to a private fingerprint', async t => {
  const { env, values } = fixture(t, new Map([['resend_last_login_ip:fixture', '192.0.2.1']]))
  const request = new Request('https://oid.invalid/login', { headers: { 'CF-Connecting-IP': '192.0.2.2' } })
  await deliverNewDeviceAlert(request, response(), env)
  assert.equal(values.get('resend_last_login_ip:fixture'), '192.0.2.1')
  assert.equal(values.has('resend_last_login_network:fixture'), false)
  env.RESEND_API_KEY = 'accept'
  await deliverNewDeviceAlert(request, response(), env)
  assert.equal(values.has('resend_last_login_ip:fixture'), false)
  assert.match(values.get('resend_last_login_network:fixture'), /^[a-f0-9]{64}$/)
  const email = globalThis.__testMail[1]
  assert.equal(email.skipTemplate, true)
  assert.match(email.text, /https:\/\/space\.otya\.site\/account\/security/)
  assert.doesNotMatch(email.text, /192\.0\.2\.2/)
  await deliverNewDeviceAlert(request, response(), env)
  assert.equal(globalThis.__testMail.length, 2)
})

test('registration never sends a duplicate when the account challenge is already reserved', async t => {
  const { env } = fixture(t)
  env.allowChallenge = false
  await deliverRegistrationEmails(response(), env)
  assert.equal(globalThis.__testChallenges.length, 1)
  assert.equal(globalThis.__testMail.length, 0)
})
