import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('customer hub promotes actual business services without exposing private workspace or media downloads', () => {
  const publicPages = ['src/app/page.tsx', 'src/components/HomeStart.tsx', 'src/components/SiteNav.tsx', 'src/app/apps/page.tsx'].map(read).join('\n')
  assert.match(publicPages, /Your Otya/)
  assert.match(publicPages, /Purchases and transactions are in person/)
  assert.doesNotMatch(publicPages, /\/admin\/ai|opoint\.otya\.site|\/download\/omy-play/)
  assert.doesNotMatch(read('src/app/apps/page.tsx'), /Omy Play/)
})
test('Atlas uses existing membership response and hides private company tools from public accounts', () => {
  const workspace = read('src/components/WorkspaceDirectory.tsx')
  assert.match(workspace, /access\?\.owner \|\| access\?\.opoint === 'active'/)
  assert.match(workspace, /product="opoint" title="Atlas"/)
  assert.match(workspace, /\/api\/account-session\/workspace-access/)
  assert.doesNotMatch(workspace, /href="https:\/\/opoint\.otya\.site/)
})
test('legacy media recovery is discoverable only as support, without reactivating its APIs', () => {
  const footer = read('src/components/SiteFooter.tsx')
  assert.match(footer, /title: 'Support'[^\n]*\['Legacy Omy Play support', '\/omy-play'\]/)
  assert.doesNotMatch(footer, /\/download\/omy-play|title: 'Services'[^\n]*Omy Play/)
  assert.match(read('src/production-router.mjs'), /isRetiredMediaPath\(url\.pathname\) && !isPublicLegacyMediaPage\(request\)/)
})
