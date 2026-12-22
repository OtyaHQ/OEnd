import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveDistributionCredential } from '../src/lib/firebase-distribution-credential.mjs'

test('dedicated distribution credential takes priority over messaging', async () => {
  assert.equal(await resolveDistributionCredential({ FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON: ' dedicated ', FCM_SERVICE_ACCOUNT_JSON: 'legacy' }), 'dedicated')
})
test('Secrets Store bindings are resolved at runtime', async () => {
  assert.equal(await resolveDistributionCredential({ FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON: { async get() { return ' dedicated ' } } }), 'dedicated')
})
test('missing dedicated config keeps legacy compatibility', async () => {
  assert.equal(await resolveDistributionCredential({ FCM_SERVICE_ACCOUNT_JSON: 'legacy' }), 'legacy')
  assert.equal(await resolveDistributionCredential({}), null)
})
test('empty or unavailable dedicated binding cannot silently select a broader credential', async () => {
  assert.equal(await resolveDistributionCredential({ FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON: '', FCM_SERVICE_ACCOUNT_JSON: 'legacy' }), null)
  await assert.rejects(resolveDistributionCredential({ FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON: { async get() { throw new Error('unavailable') } }, FCM_SERVICE_ACCOUNT_JSON: 'legacy' }))
})
test('production release wrapper actually invokes tested distribution protocol', () => {
  const source = readFileSync(new URL('../src/lib/firebase_app_distribution.ts', import.meta.url), 'utf8')
  const workflow = readFileSync(new URL('../src/release-workflow.mjs', import.meta.url), 'utf8')
  assert.match(source, /return distributeFirebaseTestBuild\(/)
  assert.match(source, /await resolveDistributionCredential\(env\)/)
  assert.match(workflow, /await mirrorApkToFirebaseAppDistribution\(/)
  assert.doesNotMatch(source, /mirrored: true/)
})
