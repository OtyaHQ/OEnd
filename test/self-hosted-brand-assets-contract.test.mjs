import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('the build creates exact local artwork before rendering the public website', () => {
  const pkg = JSON.parse(read('package.json'))
  const sync = read('scripts/sync-brand-assets.mjs')
  const mark = read('src/components/OtyaBrandMark.tsx')
  const nav = read('src/components/SiteNav.tsx')
  const footer = read('src/components/SiteFooter.tsx')

  assert.match(pkg.scripts.prebuild, /npm run sync:brand/)
  assert.match(sync, /sha256: '977722e97ce4ebe6a1857c8fce31b04ac34ae35826aa413d4f1ac759cf731445'/)
  assert.match(sync, /public\/otya-app-icon-192\.webp/)
  for (const target of [
    'public/otya-app-icon.webp',
    'public/otya-master-lockup.webp',
    'public/otya-company-footer.webp',
    'public/otya-product-opoint.webp',
    'public/otya-product-omy-play.webp',
    'public/otya-product-otya-os.webp',
    'public/otya-product-ohub.webp',
    'public/otya-product-oid.webp',
  ]) assert.ok(sync.includes(target), target)

  for (const source of [mark, nav, footer]) {
    assert.doesNotMatch(source, /https:\/\/assets\.otya\.site\/brand\/otya\/v4/)
  }
  assert.doesNotMatch(mark, /\/otya-product-(opoint|oid|ohub|otya-os)\.webp/)
  assert.match(nav, /src="\/otya-app-icon-192\.webp"/)
  assert.match(footer, /src="\/otya-app-icon-192\.webp"/)
  // The large duplicate corporate artwork stays in the approved asset inventory, not the visible footer.
  assert.doesNotMatch(footer, /src="\/otya-company-footer\.webp"/)
})

test('SEO, structured data and install manifests resolve to first-party approved artwork', () => {
  const layout = read('src/app/layout.tsx')
  const manifest = JSON.parse(read('public/manifest.json'))
  const webmanifest = JSON.parse(read('public/site.webmanifest'))
  const css = read('src/app/brand-overrides.css')

  assert.match(layout, /otya-app-icon\.webp/)
  assert.doesNotMatch(layout, /otya-product-omy-play\.webp/)
  assert.match(read('src/components/OtyaBrandMark.tsx'), /otya-product-omy-play\.webp/)
  for (const icons of [manifest.icons, webmanifest.icons]) {
    assert.deepEqual(
      icons.map(icon => icon.src),
      ['/otya-app-icon-192.webp', '/otya-app-icon.webp'],
    )
    assert.ok(icons.every(icon => icon.type === 'image/webp'))
  }
  assert.doesNotMatch(css, /https:\/\/assets\.otya\.site\/brand\/otya\/v4/)
})

test('retired OG image routes redirect to the generated canonical release card', () => {
  const config = read('next.config.mjs')
  assert.match(config, /source: '\/og-image\.jpg', destination: '\/otya-release-card\.jpg', permanent: true/)
  assert.match(config, /source: '\/og-image\.svg', destination: '\/otya-release-card\.jpg', permanent: true/)
  assert.equal(existsSync(new URL('../public/og-image.jpg', import.meta.url)), false)
  assert.equal(existsSync(new URL('../public/og-image.svg', import.meta.url)), false)
})

test('static and dynamic asset responses use the same-site resource policy', () => {
  const headers = read('public/_headers')
  const config = read('next.config.mjs')
  assert.match(headers, /Cross-Origin-Resource-Policy: same-site/)
  assert.match(config, /Cross-Origin-Resource-Policy[\s\S]{0,100}same-site/)
})
