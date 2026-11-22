import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const layout = read('src/app/layout.tsx')
const dark = read('src/app/dark-theme-brand-overrides.css')

test('dark Otya brand overrides load after the legacy global and brand styles', () => {
  const globalImport = layout.indexOf("import './globals.css'")
  const brandImport = layout.indexOf("import './brand-overrides.css'")
  const darkImport = layout.indexOf("import './dark-theme-brand-overrides.css'")
  assert.ok(globalImport >= 0 && brandImport > globalImport && darkImport > brandImport)
})

test('explicit dark mode always uses Otya colours', () => {
  assert.match(dark, /:root\\[data-theme='dark'\\]/)
  for (const token of [
    '--cosmos-primary: var(--otya-cyan)',
    '--cosmos-secondary: var(--otya-blue)',
    '--cosmos-accent: var(--otya-deep-blue)',
    '--cosmos-scaffold: var(--otya-near-black)',
    '--cosmos-surface: var(--otya-surface)',
    '--cosmos-text-primary: var(--otya-text)',
  ]) assert.ok(dark.includes(token), token)
})

test('system dark follows OS preference without overriding the explicit light theme', () => {
  const mediaStart = dark.indexOf('@media (prefers-color-scheme: dark)')
  const systemSelector = dark.indexOf(":root:not([data-theme='light'])")
  assert.ok(mediaStart >= 0 && systemSelector > mediaStart)
  assert.match(dark, /:root:not\\(\\[data-theme='light'\\]\\)/)
  assert.doesNotMatch(dark.slice(0, mediaStart), /:root:not\\(\\[data-theme='light'\\]\\)/)
  assert.ok(dark.includes("--cosmos-primary: var(--otya-cyan)"))
})
