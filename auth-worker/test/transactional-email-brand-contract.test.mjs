import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const auth = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')

test('transactional account emails use the Otya Account brand', () => {
  for (const text of [
    'Otya Account Security',
    'New sign-in to your Otya account',
    'Your Otya verification code',
    'Welcome to Otya!',
    'Your Otya password reset code',
  ]) assert.ok(auth.includes(text), text)
  for (const retiredEmailLabel of [\n    'OTYA Player Security',\n    'Your OTYA Player verification code',\n    'Welcome to OTYA Player!',\n    'Your OTYA Player password reset code',\n  ]) assert.ok(!auth.includes(retiredEmailLabel), retiredEmailLabel)
})
