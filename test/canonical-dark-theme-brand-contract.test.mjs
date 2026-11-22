import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const globalCss = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8')
const brandCss = readFileSync(new URL('../src/app/brand-overrides.css', import.meta.url), 'utf8')

test('system-dark and explicit dark themes override the retired violet global tokens', () => {
  assert.match(globalCss, /:root:not\(\[data-theme='light'\]\)/)
  assert.match(globalCss, /:root\[data-theme='dark'\]/)
  const start = brandCss.indexOf(":root:not([data-theme='light'])")
  const end = brandCss.indexOf(":root[data-theme='light']", start)
  assert.ok(start >= 0 && end > start)
  const dark = brandCss.slice(start, end)
  for (const expected of [
    '--cosmos-primary: var(--otya-cyan)',
    '--cosmos-secondary: var(--otya-blue)',
    '--cosmos-accent: var(--otya-deep-blue)',
    '--cosmos-scaffold: var(--otya-near-black)',
    '--cosmos-surface: var(--otya-surface)',
    '--cosmos-text-primary: var(--otya-text)',
    '--cosmos-divider: var(--otya-border)',
  ]) assert.ok(dark.includes(expected), expected)
  assert.doesNotMatch(dark, /#6B5CE7|#486FE8|#C453D9|#A395FF|#D980E9/)
})
