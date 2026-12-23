import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
const page = readFileSync(new URL('../src/app/download/omy-play/page.tsx', import.meta.url), 'utf8')

test('retired download page offers recovery only, with no dormant installer controls', () => {
  assert.match(page, /No public download is offered/)
  assert.match(page, /Keep your existing installation and local backups/)
  assert.match(page, /href="\/help\/?"/)
  assert.doesNotMatch(page, /DownloadPageClient|fetch\(|<button|\/api\/omy-play/)
  assert.equal(existsSync(new URL('../src/app/download/omy-play/DownloadButtons.tsx', import.meta.url)), false)
})
