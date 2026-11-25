import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const auth = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')

test('transactional account emails use Otya Communications with Otya Account copy', () => {
  assert.ok(
    auth.includes("from:    { email: 'noreply@otya.site', name: 'Otya Communications' }"),
    'central Otya Communications sender',
  )

  for (const expected of [
    'New sign-in to your Otya account',
    'Your Otya verification code',
    'Welcome to Otya!',
    'Your Otya password reset code',
  ]) assert.ok(auth.includes(expected), expected)

  for (const retiredEmailLabel of [
    'Otya Account Security',
    'OTYA Player Security',
    'Your OTYA Player verification code',
    'Welcome to OTYA Player!',
    'Your OTYA Player password reset code',
  ]) assert.ok(!auth.includes(retiredEmailLabel), retiredEmailLabel)
})
