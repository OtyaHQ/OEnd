import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('authenticated profile cannot be saved before loading verified account data', () => {
  const src = read('src/app/account/page.tsx')
  assert.ok(src.includes('if (saving || loading || !user) return'))
  assert.ok(src.includes('!user ? <section role="alert"'))
  assert.ok(src.includes('disabled={saving || loading || !user}'))
})

test('device and activity failures do not fabricate empty account history', () => {
  const devices = read('src/app/account/devices/page.tsx')
  const activity = read('src/app/account/activity/page.tsx')
  assert.ok(devices.includes('!response.ok || !Array.isArray(data.sessions)'))
  assert.ok(devices.includes('!loading && !loadFailed && sessions.length === 0'))
  assert.ok(devices.includes('if (busy || loading || loadFailed'))
  assert.ok(activity.includes('!response.ok || !Array.isArray(data.sessions)'))
  assert.ok(activity.includes('setAttempt(value => value + 1)'))
})

test('private account API requests are time-bounded and same-origin', () => {
  const helper = read('src/lib/browser-account-fetch.ts')
  assert.ok(helper.includes("credentials: 'same-origin'"))
  assert.ok(helper.includes("cache: 'no-store'"))
  assert.ok(helper.includes('AbortSignal.timeout(10000)'))
  for (const name of ['page.tsx','devices/page.tsx','security/page.tsx','sign-in-methods/page.tsx','settings/page.tsx']) assert.ok(read('src/app/account/' + name).includes("from '@/lib/browser-account-fetch'"))
})
