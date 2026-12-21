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
  assert.ok(dark.includes(":root[data-theme='dark']"))
  for (const token of [
    '--cosmos-primary: var(--otya-cyan)',
    '--cosmos-secondary: var(--otya-blue)',
    '--cosmos-accent: var(--otya-deep-blue)',
    '--cosmos-scaffold: var(--otya-near-black)',
    '--cosmos-surface: var(--otya-surface)',
    '--cosmos-text-primary: var(--otya-text)',
  ]) assert.ok(dark.includes(token), token)
})

test('device mode is resolved into the same explicit attribute as Tailwind utilities and palette tokens', () => {
  const theme = read('src/lib/theme-preference.mjs')
  const brand = read('src/app/brand-overrides.css')
  const tailwind = read('tailwind.config.ts')
  assert.doesNotMatch(dark, /@media \(prefers-color-scheme: dark\)/)
  assert.match(brand, /:root, :root\[data-theme='light'\]/)
  assert.match(brand, /--cosmos-scaffold: #F5FAFF/)
  assert.match(theme, /media.matches \? 'dark' : 'light'/)
  assert.match(theme, /root.setAttribute\('data-theme', resolved\)/)
  assert.match(tailwind, /darkMode: \['selector', '\[data-theme="dark"\]'\]/)
})
