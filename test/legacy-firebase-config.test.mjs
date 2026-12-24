import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { legacyFirebaseConfigEnabled, readOptionalRemoteConfigCache } from '../src/lib/legacy-firebase-config.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('legacy Remote Config can be disabled without removing FCM credentials', () => {
  assert.equal(legacyFirebaseConfigEnabled({}), true)
  assert.equal(legacyFirebaseConfigEnabled({ FIREBASE_REMOTE_CONFIG_ENABLED: 'true' }), true)
  assert.equal(legacyFirebaseConfigEnabled({ FIREBASE_REMOTE_CONFIG_ENABLED: 'false', FCM_SERVICE_ACCOUNT_JSON: 'not-a-real-credential' }), false)
})

test('optional cache failures do not block the Otya config fallback', async () => {
  const value = { config: { features: {} }, revision: 12 }
  assert.deepEqual(await readOptionalRemoteConfigCache(async () => value), value)
  assert.equal(await readOptionalRemoteConfigCache(async () => { throw new Error('cache unavailable') }), null)
  assert.equal(await readOptionalRemoteConfigCache(() => { throw new Error('binding unavailable') }), null)
})

test('public and admin config routes honor the legacy adapter switch', () => {
  const publicRoute = read('src/app/api/app-config/route.ts')
  const adminRoute = read('src/app/api/admin/app-config/route.ts')
  assert.match(publicRoute, /if \(!legacyFirebaseConfigEnabled\(env\)\) return null/)
  assert.match(publicRoute, /readOptionalRemoteConfigCache\(\(\) => kv.get/)
  assert.match(adminRoute, /if \(!legacyFirebaseConfigEnabled\(env\)\) return \{ configured: false, synced: false \}/)
  assert.match(adminRoute, /legacyFirebaseConfigEnabled\(env\)\s*\? kv.get\(FIREBASE_SYNC_KEY/)
})

test('new customer application has no Firebase SDK in its manifest or resolved lockfile', () => {
  for (const path of ['apps/otya-client/pubspec.yaml', 'apps/otya-client/pubspec.lock']) {
    assert.doesNotMatch(read(path), /^\s*(?:firebase[\w-]*|cloud_firestore|cloud_functions|flutterfire[\w-]*):/mi, path)
  }
})
