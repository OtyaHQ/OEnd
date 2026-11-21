import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

const activeBrandConsumers = [
  'src/components/OtyaBrandMark.tsx',
  'src/app/otya-player/page.tsx',
  'src/app/layout.tsx',
  'public/otya-ai.svg',
  'public/manifest.json',
  'public/otya-icon.svg',
  'public/site.webmanifest',
  'src/app/brand-overrides.css',
  'public/otya-icon-dark.svg',
  'public/otya-ai-thinking.svg',
  'public/otya-ai-thinking-light.svg',
]

test('website, admin wrappers and account email use one canonical Otya mark', () => {
  for (const path of activeBrandConsumers) {
    const source = read(path)
    assert.doesNotMatch(source, /otya-mark-current\.png/)
    assert.match(source, /otya-app-icon\.webp/)
  }

  const email = read('auth-worker/src/resend.ts')
  assert.match(email, /OTYA_LOGO_URL = 'https:\/\/otya\.site\/otya-app-icon\.webp'/)

  const sync = read('scripts/sync-brand-assets.mjs')
  assert.match(sync, /APPROVED_APP_COMMIT = '[a-f0-9]{40}'/)
  assert.match(sync, /EXPECTED_SHA256 = '[a-f0-9]{64}'/)
  assert.match(sync, /EXPECTED_WIDTH = 512/)
  assert.match(sync, /EXPECTED_HEIGHT = 512/)
  assert.match(sync, /TARGET = 'public\/otya-app-icon\.webp'/)
  assert.match(sync, /createHash\('sha256'\)/)
  assert.match(sync, /readVp8Dimensions/)
  assert.doesNotMatch(sync, /fetch\(|raw\.githubusercontent\.com/)
  assert.match(sync, /RETIRED_GENERATED_TARGETS/)
  assert.match(sync, /public\/otya-mark-current\.png/)
  assert.doesNotMatch(sync, /TARGET = 'public\/otya-mark-current\.png'/)
})

test('public web manifests describe the canonical 512px WebP identity', () => {
  for (const path of ['public/manifest.json', 'public/site.webmanifest']) {
    const manifest = read(path)
    assert.match(manifest, /"name": "Otya"/)
    assert.match(manifest, /"src": "\/otya-app-icon\.webp"/)
    assert.match(manifest, /"sizes": "512x512"/)
    assert.match(manifest, /"type": "image\/webp"/)
  }
})
