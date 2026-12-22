import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const source = readFileSync(new URL('../src/app/download/omy-play/DownloadButtons.tsx', import.meta.url), 'utf8')

test('download controls require a confirmed public version', () => {
  assert.match(source, /const releaseReady = !loading && !loadError && release\?\.published === true && Boolean\(release\.version\)/)
  assert.match(source, /if\(!releaseReady\)/)
  assert.match(source, /\{releaseReady && <div[\s\S]*?\{!deviceChecked\?/)
  assert.match(source, /\{releaseReady&&status==='started'/)
  assert.match(source, /No public Android release is available yet/)
})
test('availability and sharing remain accessible and do not promise an unpublished APK', () => {
  assert.match(source, /role="status"[^>]*>No public Android release/)
  assert.match(source, /When a release is available/)
  assert.match(source, /\{DOWNLOAD_PAGE\}<\/Link>/)
})
