import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { retiredMediaResponse } from '../src/lib/retired-media.mjs'
const page = readFileSync(new URL('../src/app/apps/page.tsx', import.meta.url), 'utf8')
test('official client info is truthful and no retired installer is served', async () => {
  assert.match(page, /verified Otya Client download is not available yet/)
  assert.doesNotMatch(page, /DownloadPageClient|fetch\(|\/api\/omy-play/)
  assert.equal(existsSync(new URL('../src/app/download/omy-play/page.tsx', import.meta.url)), false)
  const r=retiredMediaResponse(new Request('https://otya.site/download/omy-play/'))
  assert.equal(r.status,410)
  assert.equal(r.headers.get('location'),null)
})
