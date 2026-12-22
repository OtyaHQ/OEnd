import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const terms = readFileSync(new URL('../src/app/terms/page.tsx', import.meta.url), 'utf8')

test('public terms use current Otya product names and distinguish in-person Otya shop services', () => {
  for (const name of ['Otya Account', 'Omy Play', 'Otya physical shop', 'Otya Holdings Limited', 'support@otya.site']) {
    assert.ok(terms.includes(name), 'missing current terms reference: ' + name)
  }
  assert.match(terms, /Otya is the public name of the physical shop in the Old Market area of Mbirizi/)
  assert.match(terms, /handled in person at the shop/)
  assert.match(terms, /does not provide an online cart, checkout or online payment/)
  assert.match(terms, /URSB registration is in progress/)
  assert.doesNotMatch(terms, /Otya Media|OtyaPoint|Next may generate|Otya Player/)
})
