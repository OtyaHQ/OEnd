import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const security = readFileSync(new URL('../public/.well-known/security.txt', import.meta.url), 'utf8')

test('public security.txt exposes the canonical private reporting contract', () => {
  assert.match(security, /^Contact: mailto:support@otya\.site$/m)
  assert.match(security, /^Expires: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/m)
  assert.match(security, /^Preferred-Languages: en$/m)
  assert.match(security, /^Canonical: https:\/\/otya\.site\/\.well-known\/security\.txt$/m)
  assert.match(security, /^Policy: https:\/\/otya\.site\/help\/#security$/m)
  const help = readFileSync(new URL('../src/app/help/page.tsx', import.meta.url), 'utf8')
  assert.match(help, /<section id="security"/)
  assert.match(help, /Report a security vulnerability/)
  assert.match(help, /mailto:support@otya\.site\?subject=Otya%20security%20report/)
  assert.match(help, /Do not access data that is not yours/)
  const repositoryPolicy = readFileSync(new URL('../SECURITY.md', import.meta.url), 'utf8')
  assert.match(repositoryPolicy, /support@otya\.site/)
  assert.match(repositoryPolicy, /https:\/\/otya\.site\/help\/#security/)
  assert.doesNotMatch(repositoryPolicy, /WhatsApp|@gmail\.com/)
  const policy = readFileSync(new URL('../docs/ohub/SECURITY.md', import.meta.url), 'utf8')
  assert.match(policy, /support@otya\.site/)
  assert.doesNotMatch(security, /token|secret|password|api[_-]?key/i)
})

test('security.txt expiry cannot silently approach production staleness', () => {
  const match = security.match(/^Expires: (.+)$/m)
  assert.ok(match, 'security.txt must declare Expires')
  const expiresAt = Date.parse(match[1])
  assert.ok(Number.isFinite(expiresAt), 'security.txt Expires must be a valid timestamp')
  const minimumRemaining = 30 * 24 * 60 * 60 * 1000
  assert.ok(
    expiresAt - Date.now() > minimumRemaining,
    'security.txt expires within 30 days; renew its Expires value before production disclosure metadata becomes stale',
  )
})
