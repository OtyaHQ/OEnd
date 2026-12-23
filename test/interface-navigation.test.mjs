import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('public navigation groups links without account or session UI', () => {
  const nav = read('src/components/SiteNav.tsx')
  assert.ok(nav.includes("title: 'Explore'"))
  assert.ok(nav.includes("title: 'Company & support'"))
  assert.doesNotMatch(nav, /account-session|signOutBrowser|signedIn|space\.otya\.site|Sign in/)
  assert.ok(nav.includes('primaryLinks.map'))
  assert.ok(nav.includes("!['Developers', 'Journal'].includes(label)"))
  assert.match(nav, /<OtyaWordmark \/>/)
  assert.doesNotMatch(nav, /src="\/otya-master-lockup\.webp"/)
})

test('Space navigation exposes active section, bounded panels and keyboard escape', () => {
  const chrome = read('src/components/OtyaSpaceChrome.tsx')
  assert.ok(chrome.includes('aria-current={active'))
  assert.ok(chrome.includes('mobileClose.current?.focus()'))
  assert.ok(chrome.includes("event.key === 'Escape'"))
  assert.ok(chrome.includes('fixed left-3 right-3'))
  assert.ok(chrome.includes('No matching sections.'))
})

test('workspace groups are conditioned on verified access without private links for public users', () => {
  const workspace = read('src/components/WorkspaceDirectory.tsx')
  assert.ok(workspace.includes("(access?.owner || access?.opoint === 'active') && <section"))
  assert.ok(workspace.includes('access?.owner && <section'))
  assert.ok(workspace.includes('aria-labelledby="personal-apps-heading"'))
  assert.doesNotMatch(workspace, /opoint\.otya\.site|\/admin\/ai/)
})

test('hero accent cannot reintroduce a background gradient behind the headline', () => {
  const css = read('src/app/globals.css')
  const accent = css.match(/\.otya-home-hero \.cosmos-gradient-text\s*\{([^}]+)\}/)?.[1]
  assert.ok(accent)
  assert.match(accent, /background:\s*none/)
  assert.match(accent, /color:\s*var\(--cosmos-primary\)/)
  assert.doesNotMatch(accent, /background-image|linear-gradient/)
})

test('public information retains three entry points and keeps retired media support-only', () => {
  const home = read('src/app/page.tsx')
  const directory = read('src/app/apps/page.tsx')
  const product = read('src/app/omy-play/page.tsx')
  const start = read('src/components/HomeStart.tsx')
  assert.match(home, /otya-welcome-panel/)
  assert.match(home, /<HomeStart\s*\/>/)
  for (const href of ['/help', '/apps', '/shop']) assert.ok(start.includes(href))
  assert.match(directory, /App and shop information/)
  assert.doesNotMatch(home + directory, /otya-app-preview\.svg/)
  assert.doesNotMatch(product, /otya-app-preview\.svg|Illustrative interface preview/)
  assert.match(product, /Omy Play retirement notice/)
  assert.match(product, /href="\/help"/)
  assert.doesNotMatch(home + directory, /opoint\.otya\.site|\/admin\/ai/)
})
