import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('public customer pages do not advertise retired media', () => {
  const home = read('src/app/page.tsx')
  for (const path of ['src/app/apps/page.tsx', 'src/app/help/page.tsx', 'src/components/SiteFooter.tsx']) assert.doesNotMatch(read(path), /Omy Play|\/omy-play/)
  assert.doesNotMatch(home, /otya-app-preview\.svg/)
  assert.match(home, /otya-app-icon-192\.webp/)
  assert.doesNotMatch(home, /otya-product-omy-play\.webp/)
})

test('global social metadata describes the Otya umbrella website', () => {
  const layout = read('src/app/layout.tsx')
  assert.match(layout, /title: 'Otya — Digital products and real-world services'/)
  assert.match(layout, /Explore Otya shop services, customer app information and support in Uganda\./)
  assert.doesNotMatch(layout, /title: 'Otya — Offline Music & Video for Android'/)
})

test('public navigation exposes active pages and keyboard dismissal for mobile navigation', () => {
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


test('shop-first homepage reflects the approved Otya brand and provides clear access to services, app information and support', () => {
  const home = read('src/app/page.tsx')
  const css = read('src/app/globals.css')
  assert.match(home, /Your everyday shop/)
  assert.match(home, /Mbirizi, Lwengo/)
  assert.match(home, /\/brand\/otya-master-mark\.webp/)
  assert.match(home, /App information/)
  assert.doesNotMatch(home, /<HomeStart|href="\/(?:sign-in|account|checkout)\b/)
  assert.doesNotMatch(home, /\/download\/omy-play/)
  for (const route of ['/help', '/apps', '/shop', '/contact']) assert.ok(home.includes(route), route)
  const experience = read('src/app/web-experience.css')
  assert.match(experience, /\.otya-landing-hero/)
  assert.match(experience, /@media\(max-width:767px\)/)
  assert.match(experience, /\.otya-public-home a:focus-visible/)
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
  assert.match(nav, /aria-expanded=\{menuOpen\}/)
  assert.match(nav, /const trigger = menuButton\.current/)
  assert.match(nav, /restoreDialogTrigger\(trigger\)/)
  assert.match(read('src/lib/dialog-focus.mjs'), /getClientRects\(\)\.length/)
  assert.match(nav, /visibleDialogItems\(menuPanel\.current\)/)
  assert.doesNotMatch(nav, /account-session|signOutBrowser|signedIn|space\.otya\.site/)
})

