import test from 'node:test'
import assert from 'node:assert/strict'
import { slugifyBlogTitle, safeAfterAuthPath, isAdminPath } from '../src/lib/route-input.mjs'

test('normalization preserves stable slugs and safely handles long inputs', () => {
  for (const input of [' Hello, Otya! ', 'a___ b  - c', '----', 'a-b', 'éÅ Uganda', 'a'.repeat(120)]) {
    const previous = input.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
    assert.equal(slugifyBlogTitle(input), previous)
  }
  assert.equal(slugifyBlogTitle('-'.repeat(200000) + 'a' + '-'.repeat(200000)), 'a')
  assert.equal(slugifyBlogTitle('a' + '-'.repeat(200000) + 'b'), 'a'+'-'.repeat(79))
})
test('allow legitimate local paths and recognize admin paths with parameters', () => {
  const origin = 'https://otya.site'
  assert.equal(safeAfterAuthPath('/admin?section=users#list', origin), '/admin?section=users#list')
  assert.equal(safeAfterAuthPath('/x/../admin', origin), '/admin')
  assert.equal(safeAfterAuthPath('/about', origin), '/about')
  assert.equal(isAdminPath('/admin?section=users'), true)
  assert.equal(isAdminPath('/admin#list'), true)
  assert.equal(isAdminPath('/administrator'), false)
})
test('reject external, ambiguous or parser-normalized redirects', () => {
  const origin = 'https://otya.site'
  for (const input of [null, 'https://example.com', '//example.com', '/\\example.com', '/\t/example.com', '/x/..//example.com', '/\n/example.com', 'javascript:alert(1)']) {
    assert.equal(safeAfterAuthPath(input, origin), null, String(input))
  }
})
