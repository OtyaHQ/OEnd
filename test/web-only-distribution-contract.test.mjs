import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('public Android release is not advertised before verification', () => {
  const page = read('src/app/apps/page.tsx')
  assert.match(page, /A verified Android release is not available yet/)
  assert.doesNotMatch(page, /href=["'][^"']*(?:\.apk|\/apk\/|\/download)/)
  assert.doesNotMatch(page, /opoint\.otya\.site/)
})

test('company directory keeps private membership guard and does not advertise legacy APKs', () => {
  const view = read('src/components/WorkspaceDirectory.tsx')
  assert.match(view, /access\?\.owner \|\| access\?\.opoint === 'active'/)
  assert.match(view, /Web workspace only/)
  assert.doesNotMatch(view, /Use your installed company app|Use your installed O app/)
})

test('retained owner source checks do not produce an APK', () => {
  const workflow = read('.github/workflows/owner-client-ci.yml')
  assert.match(workflow, /flutter test/)
  assert.doesNotMatch(workflow, /flutter build apk|upload-artifact/)
})
