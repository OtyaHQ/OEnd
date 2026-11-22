import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/secure-otp.ts', import.meta.url), 'utf8')

test('password-reset sends are bounded by both email and source IP', () => {
  assert.match(source, /MAX_SENDS_PER_IP/)
  assert.match(source, /secure_otp_send:reset:\$\{email\}/)
  assert.match(source, /secure_otp_send_ip:reset:\$\{ip\}/)
  assert.match(source, /Promise\.all\(\[/)
  assert.match(source, /if \(!emailAllowed \|\| !ipAllowed\)/)
})

test('password-reset verification is bounded across distributed IPs', () => {
  assert.match(source, /MAX_ATTEMPTS_PER_EMAIL/)
  assert.match(source, /secure_otp_attempt:reset:\$\{email\}:\$\{ip\}/)
  assert.match(source, /secure_otp_attempt_global:reset:\$\{email\}/)
  assert.match(source, /if \(!ipAllowed \|\| !emailAllowed\)/)
  assert.match(source, /delete\(`secure_otp_attempt_global:reset:\$\{email\}`\)/)
})

test('failed password-reset delivery removes the unusable reset code', () => {
  assert.match(source, /const resetKey = `otp:\$\{email\}`/)
  assert.match(source, /await env\.AUTH_KV\.delete\(resetKey\)/)
  assert.match(source, /Password-reset email failed/)
})

test('failed password-reset delivery still keeps the account response generic', () => {
  const forgotStart = source.indexOf("if (path === '/auth/forgot-password')")
  const resetStart = source.indexOf("if (path === '/auth/reset-password')")
  const forgotBlock = source.slice(forgotStart, resetStart)

  assert.match(forgotBlock, /catch \(error\) \{[\s\S]*AUTH_KV\.delete\(resetKey\)[\s\S]*\}/)
  assert.match(forgotBlock, /return json\(\{ ok: true, message: GENERIC_RESET_MESSAGE \}\)/)
  assert.doesNotMatch(forgotBlock, /Password-reset email is temporarily unavailable/)
})

test('failed verification delivery removes the unusable verification code', () => {
  assert.match(source, /const verificationKey = `verify_otp:\$\{user\.id\}`/)
  assert.match(source, /await env\.AUTH_KV\.delete\(verificationKey\)/)
  assert.match(source, /Verification email failed/)
  assert.match(source, /Verification email is temporarily unavailable/)
})

test('OTP endpoints add a per-IP Cloudflare edge burst limit while preserving KV windows', () => {
  assert.match(source, /AUTH_EDGE_RATE_LIMITER/)
  assert.match(source, /secure-otp-edge:\$\{path\}:\$\{clientIp\(request\)\}/)
  assert.match(source, /if \(!\(await edgeBurstAllowed\(request, env, path\)\)\) return rateLimited\(\)/)
  assert.match(source, /Retry-After/)
  assert.match(source, /Cache-Control/)
  assert.match(source, /secure_otp_send_ip:reset:/)
  assert.match(source, /MAX_SENDS_PER_IP = 12/)
})

test('Cloudflare OTP edge rate limit has a bounded namespace and period', () => {
  const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
  assert.match(config, /name = "AUTH_EDGE_RATE_LIMITER"/)
  assert.match(config, /namespace_id = "2001"/)
  assert.match(config, /limit = 15/)
  assert.match(config, /period = 60/)
})

test('edge rate limit outages fail open only to existing durable KV abuse controls', () => {
  const helper = source.slice(source.indexOf('async function edgeBurstAllowed'), source.indexOf('function toHex'))
  assert.match(helper, /catch \(error\)/)
  assert.match(helper, /return true/)
  assert.match(helper, /secondary burst-control layer/)
  assert.match(source, /MAX_SENDS_PER_IP = 12/)
  assert.match(source, /MAX_ATTEMPTS_PER_EMAIL = 16/)
})
