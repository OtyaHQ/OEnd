import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const authEntrypoint = readFileSync(new URL('../auth-worker/src/entrypoint.ts', import.meta.url), 'utf8')
const systemContract = readFileSync(new URL('../docs/V1_SYSTEM_CONTRACT.md', import.meta.url), 'utf8')

test('Firebase is not a production Otya authentication provider', () => {
  assert.doesNotMatch(authEntrypoint, /handleFirebaseLogin/)
  assert.doesNotMatch(authEntrypoint, /\/auth\/firebase/)
  assert.equal(existsSync(new URL('../auth-worker/src/firebase-auth.ts', import.meta.url)), false)
})

test('approved Firebase capabilities remain platform services rather than account authority', () => {
  assert.match(systemContract, /OID is the canonical account\/session authority/)
  assert.match(systemContract, /FCM is transport only/)
  assert.match(systemContract, /Remote Config cannot override identity, financial, or maintenance safety gates/)
  assert.match(systemContract, /do not reuse retired product identities/)
})
