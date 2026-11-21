import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('admin AI uses the approved Otya identity while generic loading stays quiet', () => {
  const mark = read('src/components/OtyaBrandMark.tsx')
  const consoleUi = read('src/app/admin/ai/ConsoleClient.tsx')
  const loading = read('src/app/loading.tsx')
  const brandCss = read('src/app/brand-overrides.css')

  assert.match(mark, /ai\?: boolean/)
  assert.match(mark, /Otya assistant/)
  assert.match(mark, /src="\/otya-app-icon\.webp"/)
  assert.match(mark, /otya-brand-thinking/)
  assert.doesNotMatch(mark, /otya-mark-current\.png|otya-ai-thinking\.svg|otya-ai\.svg/)

  assert.match(consoleUi, /<OtyaBrandMark ai/)
  assert.match(consoleUi, /<OtyaBrandMark ai[^>]*thinking/)
  assert.match(consoleUi, />O</)

  assert.match(loading, />Loading<\/span>/)
  assert.match(loading, /animate-pulse/)
  assert.doesNotMatch(loading, /OtyaBrandMark/)
  assert.doesNotMatch(loading, /Loading Otya Player/)
  assert.match(brandCss, /@keyframes otya-brand-thinking/)
  assert.match(brandCss, /prefers-reduced-motion: reduce/)
})

test('website metadata and visual tokens match the owner-approved Otya brand', () => {
  const layout = read('src/app/layout.tsx')
  const brand = read('src/app/brand-overrides.css')
  const manifest = read('public/manifest.json')
  const secondaryManifest = read('public/site.webmanifest')
  const sync = read('scripts/sync-brand-assets.mjs')

  assert.match(layout, /const OTYA_MARK = '\/otya-app-icon\.webp'/)
  assert.match(layout, /import '\.\/brand-overrides\.css'/)
  assert.match(layout, /#050812/)

  for (const token of [
    '--otya-cyan: #27E8FF',
    '--otya-blue: #126BFF',
    '--otya-deep-blue: #173BFF',
    '--otya-near-black: #050812',
    '--otya-surface: #0A1020',
  ]) assert.ok(brand.includes(token), 'missing approved brand token: ' + token)

  assert.equal(JSON.parse(manifest).name, 'Otya')
  assert.equal(JSON.parse(manifest).short_name, 'Otya')
  assert.equal(JSON.parse(secondaryManifest).name, 'Otya')
  assert.match(manifest, /otya-app-icon\.webp/)
  assert.match(secondaryManifest, /otya-app-icon\.webp/)
  assert.match(manifest, /#050812/)
  assert.match(secondaryManifest, /#050812/)

  assert.match(sync, /EXPECTED_SHA256 = '[a-f0-9]{64}'/)
  assert.match(sync, /APPROVED_APP_COMMIT = '[a-f0-9]{40}'/)
  assert.match(sync, /EXPECTED_WIDTH = 512/)
  assert.match(sync, /EXPECTED_HEIGHT = 512/)
  assert.match(sync, /TARGET = 'public\/otya-app-icon\.webp'/)
  assert.match(sync, /createHash\('sha256'\)/)
  assert.doesNotMatch(sync, /fetch\(|raw\.githubusercontent\.com/)
  assert.doesNotMatch(brand, /--otya-red:|--otya-yellow:|--otya-blue: #2979FF/i)
})
