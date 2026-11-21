import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('the public Otya site names the public product family and Opoint shop consistently', () => {
  const nav = read('src/components/SiteNav.tsx')
  const footer = read('src/components/SiteFooter.tsx')
  const home = read('src/app/page.tsx')
  const apps = read('src/app/apps/page.tsx')
  const constants = read('src/lib/constants.ts')
  const sitemap = read('src/app/sitemap.ts')

  for (const [source, expected] of [
    [nav, "['Opoint', '/shop']"],
    [nav, "['Omy Play', '/omy-play']"],
    [footer, "['Omy Play', '/omy-play']"],
    [footer, "['Opoint shop', '/shop']"],
    [home, 'Omy Play'],
    [home, 'Opoint'],
    [apps, 'Omy Play'],
    [apps, 'Opoint'],
    [apps, 'Otya Help'],
    [constants, "player: 'Omy Play'"],
    [constants, "ai: 'O'"],
    [constants, "backend: 'OEnd'"],
    [sitemap, '/shop'],
  ]) assert.ok(source.includes(expected), 'missing canonical brand text: ' + expected)

  for (const source of [nav, footer, home, apps, constants, sitemap]) {
    assert.doesNotMatch(source, /OtyaPoint|\/opoint|\/otyapoint/)
  }
})

test('canonical Omy Play pages and legacy paths preserve existing public links', () => {
  const router = read('src/production-router.mjs')
  const sitemap = read('src/app/sitemap.ts')
  const player = read('src/app/omy-play/page.tsx')
  const download = read('src/app/download/omy-play/page.tsx')
  const opoint = read('src/app/opoint/page.tsx')
  const shop = read('src/app/shop/page.tsx')

  assert.match(router, /\['\/otya-player', '\/omy-play'\]/)
  assert.match(router, /\['\/download\/otya-player', '\/download\/omy-play'\]/)
  assert.match(router, /\['\/otyapoint', '\/shop'\]/)
  assert.match(router, /\['\/opoint', '\/shop'\]/)
  assert.match(router, /status: 308/)
  assert.match(player, /canonical: 'https:\/\/otya\.site\/omy-play'/)
  assert.match(download, /canonical: 'https:\/\/otya\.site\/download\/omy-play'/)
  assert.match(opoint, /redirect\('\/shop'\)/)
  assert.match(shop, /canonical: `\$\{SITE_URL\}\/shop`/)
  assert.match(shop, /name: 'Opoint'/)
  assert.match(sitemap, /\$\{BASE\}\/omy-play/)
  assert.match(sitemap, /\$\{BASE\}\/shop/)
  assert.doesNotMatch(sitemap, /\/opoint|\/otyapoint|\$\{BASE\}\/ask|otya-player/)
})

test('site structured data identifies the actual Omy Play Android package', () => {
  const layout = read('src/app/layout.tsx')
  assert.match(layout, /name: 'Omy Play'/)
  assert.match(layout, /identifier: 'com\.otya\.omyplay'/)
  assert.match(layout, /\$\{SITE_URL\}\/omy-play/)
  assert.doesNotMatch(layout, /com\.otyaplayer\.app|otya-player|Otya Media|OtyaPoint/)
})

test('the site and its generated Open Graph card use the owner-approved permanent mark', () => {
  const mark = read('src/components/OtyaBrandMark.tsx')
  const sync = read('scripts/sync-brand-assets.mjs')
  const social = read('public/brand/otya-social-card.svg')
  const stylesheet = read('src/app/brand-overrides.css')
  assert.match(mark, /otya-app-icon\.webp/)
  assert.match(sync, /assets\/branding\/otya_app_icon\.webp/)
  assert.match(sync, /EXPECTED_SHA256/)
  assert.match(sync, /TARGET = 'public\/otya-app-icon\.webp'/)
  assert.match(social, /#27E8FF/)
  assert.match(social, /#126BFF/)
  assert.match(social, /#173BFF/)
  assert.match(social, /One ecosystem\. Endless possibilities\./)
  assert.match(social, /Innovate \| Connect \| Grow/)
  assert.match(social, /One ecosystem\. Endless possibilities\./)
  assert.match(social, /Innovate \| Connect \| Grow/)
  assert.doesNotMatch(social, /#7C3AED|petersmartlink\.com|Otya Media/)
  assert.match(stylesheet, /--otya-cyan: #27E8FF/i)
  assert.match(stylesheet, /--otya-blue: #126BFF/i)
  assert.match(stylesheet, /--otya-deep-blue: #173BFF/i)
})
