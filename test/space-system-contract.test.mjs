import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const space = read('src/app/space/page.tsx')
const chrome = read('src/components/OtyaSpaceChrome.tsx')
const accountLayout = read('src/app/account/layout.tsx')

test('Space is the customer account home, not an owner console', () => {
  assert.match(space, /Your local Otya account space/)
  assert.match(space, /Manage account/)
  assert.doesNotMatch(space, /Playlist recovery/)
  assert.doesNotMatch(space, /Open Next/)
  assert.match(accountLayout, /OtyaSpaceGate/)
})

test('customer navigation has no browser owner controls', () => {
  assert.doesNotMatch(chrome, /\/api\/admin\/session/)
  assert.doesNotMatch(chrome, /petersmartlink\.com\/admin/)
  assert.doesNotMatch(chrome, /label: 'Next'/)
  assert.match(chrome, /label: 'Account overview'/)
  assert.match(chrome, /label: 'Help & Docs'/)
})

test('Space account home no longer promotes the discontinued media product', () => {
  assert.doesNotMatch(space, /Omy Play|Device-first in v1|Playlist recovery/)
})


test('developer connections are exposed as a customer Space feature, not an owner admin panel', () => {
  const manager = read('src/app/developer-connections/page.tsx')
  assert.match(space, /Developer connections/)
  assert.match(manager, /fetch\('\/api\/account-session\/' \+ path/)
  assert.match(manager, /accountFetch\('mcp\/clients'\)/)
  assert.match(manager, /accountFetch\('mcp\/grants'\)/)
  assert.match(manager, /status:read/)
  assert.doesNotMatch(manager, /client_secret|access_token|refresh_token/)
})
