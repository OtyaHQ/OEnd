import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const activeBrandConsumers = [
  'src/components/OtyaBrandMark.tsx',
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
    assert.doesNotMatch(source, /otya-mark-current\.png/, `${path} still references the retired mark`)
    assert.match(source, /assets\.otya\.site\/brand\/otya\/v4|otya-app-icon\.webp/, `${path} must resolve to an approved Otya artwork asset`)
  }

  for (const path of ['src/app/omy-play/page.tsx', 'src/app/download/omy-play/page.tsx']) {
    const page = read(path)
    assert.match(page, /<SiteNav \/>/)
    assert.match(page, /<SiteFooter \/>/)
    assert.doesNotMatch(page, /otya-mark-current\.png|otya-product-omy-play|otya-app-preview/)
  }
  const sync = read('scripts/sync-brand-assets.mjs')
  assert.match(sync, /apps\/otya-client\/assets\/brand\/otya-master-icon\.png/)
  assert.match(sync, /sha256: '455e9c381210997752dfd9af15454822ca0253ce3082aff5ed45241e200d4a3b'/)
  assert.match(sync, /public\/otya-app-icon\.webp/)
  assert.match(sync, /public\/brand\/otya-master-mark\.webp/)
  assert.match(sync, /2f1694daa4aada8777ee3d4a593d380c091ed96eeb0af6b561a637f6d54138b3/)
  assert.match(sync, /width: 1024, height: 1024/)
  assert.doesNotMatch(sync, /fetch\(/)
  assert.doesNotMatch(sync, /assets\.otya\.site/)
  const generation = sync.slice(sync.indexOf('async function sync()'))
  assert.doesNotMatch(generation, /otya-product-(opoint|omy-play|otya-os|ohub|oid)/)
  assert.match(generation, /otya-release-card\.jpg/)
  assert.match(sync, /RETIRED_GENERATED_TARGETS/)
  assert.match(sync, /public\/otya-product-strip\.webp/)
  assert.match(sync, /public\/otya-mark-current\.png/)
  assert.doesNotMatch(sync, /SOURCE[^\n]*otya_mark_current\.png/)
  assert.doesNotMatch(sync, /TARGET = 'public\/otya-mark-current\.png'/)
})

test('public web manifests describe the canonical 512px WebP identity', () => {
  for (const path of ['public/manifest.json', 'public/site.webmanifest']) {
    const manifest = read(path)
    assert.match(manifest, /"name": "Otya"/)
    assert.match(manifest, /otya-app-icon\.webp/)
    assert.match(manifest, /"sizes": "512x512"/)
    assert.match(manifest, /"type": "image\/webp"/)
  }
})

