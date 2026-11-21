import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

const activeBrandConsumers = [
  'src/components/OtyaBrandMark.tsx',
  'src/app/otya-player/page.tsx',
  'src/app/layout.tsx',
  'auth-worker/src/resend.ts',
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

  const sync = read('scripts/sync-brand-assets.mjs')
  assert.match(sync, /https:\/\/assets\.otya\.site\/brand\/otya\/v4\/otya-master-icon-512\.webp/)
  assert.match(sync, /sha256: '[a-f0-9]{64}'/)
  assert.match(sync, /target: 'public\/otya-app-icon\.webp'/)
  assert.match(sync, /target: 'public\/otya-master-lockup\.webp'/)
  assert.match(sync, /target: 'public\/otya-company-footer\.webp'/)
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
