import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const deploy=readFileSync(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8')
const smoke=readFileSync(new URL('../scripts/verify-production-smoke.sh',import.meta.url),'utf8')
test('production deployment verifies Turnstile remains usable after Cloudflare propagation', () => {
  assert.match(deploy,/verify-production:/)
  assert.match(deploy,/bash scripts\/verify-production-smoke\.sh/)
  assert.match(smoke,/https:\/\/otya\.site\/api\/security\/turnstile\/config/)
  assert.match(smoke,/\.turnstile == true/)
  assert.match(smoke,/\.siteKey \| type == "string" and length > 0/)
  assert.match(deploy,/TURNSTILE_SITE_KEY/)
  assert.match(deploy,/TURNSTILE_SECRET_KEY/)
})
test('OEnd deploy verifies public security disclosure and sanitized live status', () => {
  assert.match(deploy,/name: Verify core trust surfaces and Smoke-test OTYA public surfaces/)
  assert.match(deploy,/needs\.plan-deploy\.outputs\.any_runtime == 'true'/)
  assert.match(smoke,/https:\/\/otya\.site\/\.well-known\/security\.txt/)
  assert.match(smoke,/Contact: mailto:support@otya\.site/)
  assert.match(smoke,/https:\/\/otya\.site\/api\/status/)
  assert.match(smoke,/assert_redirect "https:\/\/status\.otya\.site\/" "\/status\/"/)
  assert.ok(smoke.includes('((.components | keys | sort) == ["O", "accounts", "website"])'))
  assert.ok(smoke.includes('all(.components[]; . == "operational" or . == "degraded")'))
  assert.ok(smoke.includes('https://otya.site/.well-known/security.txt'))
  assert.ok(smoke.includes('Contact: mailto:support@otya.site'))
  assert.match(smoke,/Core public trust surfaces are healthy and privacy-bounded/)
})
test('production verification stays tied to an explicitly authorized runtime deploy', () => {
  assert.match(deploy,/github\.event_name == 'workflow_dispatch'/)
  assert.match(deploy,/needs\.authorize-deploy\.result == 'success'/)
  assert.match(deploy,/needs\.plan-deploy\.outputs\.any_runtime == 'true'/)
  assert.match(deploy,/Smoke-test OTYA public surfaces/)
  assert.match(smoke,/api\.otya\.site\/api\/opoint\/v1\/products/)
})
