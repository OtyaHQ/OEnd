import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Opoint is the public identity of the physical shop', () => {
  const navigation = read('src/components/SiteNav.tsx')
  const home = read('src/components/HomeStart.tsx')
  const products = read('src/app/apps/page.tsx')
  const footer = read('src/components/SiteFooter.tsx')
  const sitemap = read('src/app/sitemap.ts')
  const homepage = read('src/app/page.tsx')

  assert.match(navigation, /\['Opoint', '\/shop'\]/)
  assert.match(home, /Opoint · Physical shop/)
  assert.match(products, /Opoint shop/)
  assert.match(footer, /\['Opoint shop', '\/shop'\]/)
  assert.match(sitemap, /\$\{BASE\}\/shop/)
  for (const source of [navigation, home, products, footer, sitemap, homepage]) {
    assert.doesNotMatch(source, /OtyaPoint|\/opoint|\/otyapoint/)
  }
})

test('Opoint shop page describes the real physical shop without invented contact details', () => {
  const page = read('src/app/shop/page.tsx')
  assert.match(page, /name: 'Opoint'/)
  assert.match(page, /Opoint is in the Old Market area/)
  assert.match(page, /Mbirizi/)
  assert.match(page, /Lwengo District/)
  assert.match(page, /Phones & accessories/)
  assert.match(page, /Electronics/)
  assert.match(page, /Mobile-money agency/)
  assert.match(page, /google\.com\/maps\/search/)
  assert.match(page, /support@otya\.site/)
  assert.doesNotMatch(page, /OtyaPoint|tel:|wa\.me|openingHours|telephone:/i)
})

test('legacy private application paths redirect to the physical shop page', () => {
  const router = read('src/production-router.mjs')
  const opoint = read('src/app/opoint/page.tsx')
  const oldOpoint = read('src/app/otyapoint/page.tsx')

  assert.match(router, /\['\/opoint', '\/shop'\]/)
  assert.match(router, /\['\/otyapoint', '\/shop'\]/)
  assert.match(opoint, /redirect\('\/shop'\)/)
  assert.match(oldOpoint, /redirect\('\/shop'\)/)
})
