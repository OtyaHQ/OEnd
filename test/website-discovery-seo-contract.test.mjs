import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('sitemap includes public discovery pages and excludes the contact redirect', () => {
  const sitemap = read('src/app/sitemap.ts')
  const contact = read('src/app/contact/page.tsx')

  assert.match(sitemap, /\$\{BASE\}\/blog/)
  assert.match(sitemap, /\$\{BASE\}\/developers/)
  assert.match(sitemap, /\$\{BASE\}\/help/)
  assert.doesNotMatch(sitemap, /\$\{BASE\}\/contact/)
  assert.match(contact, /redirect\('\/help#contact'\)/)
})

test('Otya Journal declares a canonical URL', () => {
  const blog = read('src/app/blog/page.tsx')
  assert.match(blog, /canonical: 'https:\/\/otya\.site\/blog\/'/)
})

