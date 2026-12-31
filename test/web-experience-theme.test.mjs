import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { initialThemeScript, normalizeTheme, resolveTheme } from '../src/lib/theme-preference.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
function browser({ saved = null, deviceDark = false, blocked = false } = {}) {
  const attrs = new Map()
  const root = { setAttribute(key, value) { attrs.set(key, value) }, style: {} }
  const meta = { setAttribute(key, value) { this[key] = value } }
  const listeners = new Map()
  const document = { documentElement:root, querySelector: () => meta, addEventListener() {} }
  let stored = saved
  const media = { matches: deviceDark, addEventListener(_, cb) { this.onChange = cb } }
  const window = {
    matchMedia: () => media,
    localStorage: { getItem() { if (blocked) throw new Error('blocked'); return stored }, setItem(_, v) { if (blocked) throw new Error('blocked'); stored = v } },
    addEventListener(key, cb) { listeners.set(key, cb) },
    dispatchEvent(e) { listeners.get(e.type)?.(e) }
  }
  class Event { constructor(type) { this.type = type } }
  runInNewContext(initialThemeScript, { document, window, Event })
  return {
    choice: () => attrs.get('data-theme-preference'),
    theme: () => attrs.get('data-theme'),
    scheme: () => root.style.colorScheme,
    meta: () => meta.content,
    choose: detail => window.dispatchEvent({ type: 'otya-theme-change', detail }),
    changeDevice: matches => {media.matches = matches;media.onChange()},
    storage: value => {stored = value;window.dispatchEvent({type:'storage', key:'otya_theme'})},
    stored: () => stored
  }
}

test('first visit is light, saved explicit choices win, and invalid choices fail to light', () => {
  for (const deviceDark of [false,true]) {
    for (const saved of [null,'invalid','light','dark','system']) {
      const b = browser({saved,deviceDark})
      assert.equal(b.choice(), normalizeTheme(saved))
      assert.equal(b.theme(), resolveTheme(saved,deviceDark))
      assert.equal(b.scheme(), b.theme())
      assert.equal(b.meta(), b.theme() === 'dark' ? '#08265C' : '#F5FAFF')
    }
  }
})

test('user choice persists, explicit light ignores dark OS, and device mode tracks OS changes', () => {
  const b = browser({deviceDark:true})
  b.choose('dark');assert.equal(b.theme(),'dark');assert.equal(b.stored(),'dark')
  b.choose('light');b.changeDevice(false);b.changeDevice(true);assert.equal(b.theme(),'light')
  b.choose('system');assert.equal(b.theme(),'dark');b.changeDevice(false);assert.equal(b.theme(),'light')
  assert.equal(b.choice(),'system');assert.equal(b.stored(),'system')
  b.storage('dark');assert.equal(b.theme(),'dark');assert.equal(b.choice(),'dark')
})

test('storage-denied browsers retain working appearance selection', () => {
  const b = browser({blocked:true,deviceDark:true})
  assert.equal(b.theme(),'light')
  b.choose('dark');assert.equal(b.theme(),'dark')
  b.choose('system');b.changeDevice(false);assert.equal(b.theme(),'light')
})

test('public site and Space have explicit appearance control and optional reduced-motion effects', () => {
  const layout = read('src/app/layout.tsx'), control = read('src/app/ThemeControl.tsx')
  assert.match(layout,/data-theme="light"/)
  assert.match(layout,/initialThemeScript/)
  for (const mode of ['light','dark','system']) assert.ok(control.includes('value="' + mode + '"'))
  const css = read('src/app/web-experience.css')
  assert.match(css, /prefers-reduced-motion: no-preference/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /animation: none !important/)
  assert.doesNotMatch(css, /opacity:\s*0\s*[;}]/)
  assert.match(read('src/components/SiteNav.tsx'), /<ThemeControl compact/)
  assert.match(read('src/components/OtyaSpaceChrome.tsx'), /<ThemeControl compact/)
  assert.match(read('src/components/SiteFooter.tsx'), /<ThemeControl \/>/)
})

test('public operator attribution matches existing legal disclosures without adding invented titles or personal contact details', () => {
  const operator = read('src/lib/public-operator.ts')
  assert.match(operator,/name: 'Peter Katabira'/)
  assert.match(operator,/role: 'Current individual operator'/)
  assert.doesNotMatch(operator, /CEO|Managing Director|Founder|@|phone/i)
  for (const path of ['src/app/terms/page.tsx','src/app/privacy/page.tsx']) assert.match(read(path), /Peter Katabira/)
  assert.match(read('src/app/company/page.tsx'), /id="operator"/)
  assert.match(read('src/app/press/page.tsx'), /PUBLIC_OPERATOR.name/)
  assert.match(read('src/components/SiteFooter.tsx'), /company#operator/)
  assert.doesNotMatch(read('src/components/SiteFooter.tsx'), /otya-company-footer.webp/)
})

test('primary action uses an accessible deeper Otya blue instead of bright blue on white', () => {
  const brand = read('src/app/brand-overrides.css')
  assert.match(brand,/--otya-blue: #1677FF/)
  const [,hex] = brand.match(/--otya-action-blue: #([A-Fa-f0-9]{6})/)
  const rgb = hex.match(/../g).map(channel => parseInt(channel,16)/255)
  const linear = rgb.map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
  const luminance = linear[0]*.2126 + linear[1]*.7152 + linear[2]*.0722
  assert.ok(1.05/(luminance+.05) >= 4.5)
  const footer = read('src/components/SiteFooter.tsx')
  assert.match(footer,/\['Delete account', '\/delete-account'\]/)
  assert.match(footer,/LEGAL_LINKS.map/)
})

test('the welcome panel and product card follow shared light and dark surface tokens', () => {
  const css = read('src/app/web-experience.css')
  const welcome = css.slice(css.indexOf('.otya-welcome-panel {'), css.indexOf('.otya-support-band'))
  assert.match(welcome, /background: radial-gradient\([^;]+var\(--cosmos-surface\)/)
  assert.match(welcome, /color: var\(--cosmos-text-primary\)/)
  assert.match(welcome, /color: var\(--cosmos-text-secondary\)/)
  assert.match(welcome, /background: var\(--otya-action-blue\); color: #fff/)
  assert.doesNotMatch(welcome, /#08265c|#164982|#dce9fb/i)
  assert.match(css, /\.otya-start-card:focus-visible/)
  assert.match(css, /max-width: 479px/)
})


test('public home prioritizes the real shop location, services and contact without staff access', () => {
  const home=read('src/app/page.tsx'), css=read('src/app/web-experience.css'), nav=read('src/components/SiteNav.tsx');
  assert.match(home,/id="visit-heading">Find our shop/);
  assert.match(home,/Old Market area/);
  assert.match(home,/href="\/shop"/);
  assert.match(home,/href="\/contact"/);
  assert.doesNotMatch(home,/atlas\.otya\.site|\/workspace|checkout|sign-in/i);
  assert.match(css,/\.otya-visit-panel\{/);
  assert.match(css,/@media\(max-width:767px\)[\s\S]*\.otya-landing-hero\{grid-template-columns:1fr/);
  assert.match(nav,/min-width: 1024px/);
  assert.match(nav,/lg:hidden/);
  assert.match(nav,/lg:flex/);
});
