import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
const read = path => readFileSync(path, 'utf8')
test('public Otya surfaces and retired download route naming stay canonical', () => {
  const apk=read('src/app/apk/[file]/route.ts'), page=read('src/app/apps/page.tsx'), shell=read('src/components/OtyaSpaceChrome.tsx'), router=read('src/production-router.mjs')
  assert.match(apk,/Otya-arm64\.apk/)
  assert.match(apk,/Otya-arm32\.apk/)
  assert.doesNotMatch(apk,/OtyaPlayer/)
  assert.match(page,/Otya Client/)
  assert.match(page,/verified Otya Client download is not available yet/)
  assert.doesNotMatch(page,/DownloadPageClient|fetch\(|\/omy-play/)
  assert.match(router,/isRetiredMediaPath\(url\.pathname\)/)
  assert.doesNotMatch(shell,/label: 'Next'/)
  assert.match(shell,/>Otya<\/div><div className="text-sm otya-muted">Space<\/div>/)
  assert.match(shell,/aria-label="Otya Space home"/)
  assert.doesNotMatch(shell,/Otya AI/)
})
