import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('retired media pages provide static recovery information without advertisement or release requests', () => {
  const home = read('src/app/page.tsx')
  for (const path of ['src/app/omy-play/page.tsx', 'src/app/download/omy-play/page.tsx']) {
    const page = read(path)
    assert.match(page, /robots: \{ index: false, follow: true \}/)
    assert.match(page, /discontinued/i)
    assert.match(page, /local (media and )?backups/i)
    assert.match(page, /href="\/help"/)
    assert.doesNotMatch(page, /otya-app-preview|DownloadPageClient|getCloudflareContext|getKV|LATEST_BUILD_INFO|fetch\(/)
  }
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


test('corporate homepage reflects the approved Otya brand and gives equal access to key services', () => {
  const home = read('src/app/page.tsx')
  const start = read('src/components/HomeStart.tsx')
  const css = read('src/app/globals.css')
  assert.match(home, /Digital products\.<br\/>/)
  assert.match(home, /Real-world services\./)
  assert.match(home, /Otya Client information & downloads/)
  assert.doesNotMatch(home, /\/download\/omy-play/)
  assert.match(start, /md:grid-cols-3/)
  for (const route of ['/help', '/apps', '/shop']) assert.ok(start.includes(route), route)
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

