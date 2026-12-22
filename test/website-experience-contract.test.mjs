import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('dedicated Omy Play page shows the labelled product-interface preview without repetition across the website', () => {
  const asset = read('public/brand/otya-app-preview.svg')
  const home = read('src/app/page.tsx')
  const product = read('src/app/omy-play/page.tsx')

  assert.ok(existsSync(new URL('../public/brand/otya-app-preview.svg', import.meta.url)))
  for (const label of ['Video', 'Music', 'Me', 'Omy Play']) assert.ok(asset.includes(label), label)
  for (const source of [product]) {
    assert.match(source, /\/brand\/otya-app-preview\.svg/)
    assert.match(source, /Illustrative interface preview/)
    assert.match(source, /not an in-app screenshot/)
  }
  assert.doesNotMatch(home, /otya-app-preview\.svg/)
  assert.match(home, /otya-app-icon-192\.webp/)
  assert.doesNotMatch(home, /otya-product-omy-play\.webp/)
  assert.match(product, /alt="Illustrative Omy Play interface/)
})

test('global social metadata describes the Otya umbrella website', () => {
  const layout = read('src/app/layout.tsx')
  assert.match(layout, /title: 'Otya — Digital products and real-world services'/)
  assert.match(layout, /Explore Otya products, secure account services and real-world shop services in Uganda\./)
  assert.doesNotMatch(layout, /title: 'Otya — Offline Music & Video for Android'/)
})

test('public navigation exposes active pages and keyboard dismissal for account menus', () => {
  const nav = read('src/components/SiteNav.tsx')
  assert.match(nav, /usePathname/)
  assert.match(nav, /aria-current={active \? 'page' : undefined}/)
  assert.match(nav, /event\.key === 'Escape'/)
})

test('footer surfaces contact, documentation, service status and press information', () => {
  const footer = read('src/components/SiteFooter.tsx')
  for (const label of ['Contact', 'Documentation', 'Service status', 'Press & media']) {
    assert.ok(footer.includes(label), label)
  }
})


test('corporate homepage reflects the approved Otya brand and gives equal access to key services', () => {
  const home = read('src/app/page.tsx')
  const start = read('src/components/HomeStart.tsx')
  const css = read('src/app/globals.css')
  assert.match(home, /Digital products\.<br\/>/)
  assert.match(home, /Real-world services\./)
  assert.match(home, /Open Otya/)
  assert.doesNotMatch(home, /\/download\/omy-play/)
  assert.match(start, /md:grid-cols-3/)
  for (const route of ['/help', 'https://space.otya.site/account/', '/shop']) assert.ok(start.includes(route), route)
  for (const token of ['#08265C', '#0758CF', '#087F8C', '#F6F9FD']) assert.ok(css.includes(token), token)
  assert.match(css, /\.otya-start-card/)
})

test('mobile navigation uses the same breakpoint for dismissal and visibility and keeps all links scrollable', () => {
  const nav = read('src/components/SiteNav.tsx')
  assert.match(nav, /matchMedia\('\(min-width: 1280px\)'\)/)
  assert.match(nav, /hidden xl:flex/)
  assert.equal((nav.match(/xl:hidden/g) || []).length, 2)
  assert.match(nav, /min-h-0 flex-1 overflow-y-auto overscroll-contain/)
  assert.match(nav, /closeMenuButton\.current\?\.focus\(\)/)
  assert.match(nav, /tabIndex=\{-1\} aria-hidden="true"/)
  assert.match(nav, /aria-expanded=\{signedIn \? accountOpen : undefined\}/)
  assert.match(nav, /getClientRects\(\)\.length/)
  assert.match(nav, /disabled=\{isSigningOut\}/)
})

