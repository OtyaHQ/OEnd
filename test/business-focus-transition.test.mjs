import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('customer hub promotes actual business services without exposing private workspace or media downloads', () => {
  const publicPages = ['src/app/page.tsx', 'src/components/HomeStart.tsx', 'src/components/SiteNav.tsx', 'src/app/apps/page.tsx'].map(read).join('\n')
  assert.match(publicPages, /Your Otya/)
  assert.match(publicPages, /Purchases and transactions are in person/)
  assert.doesNotMatch(publicPages, /\/admin\/ai|opoint\.otya\.site|\/download\/omy-play/)
  assert.match(read('src/app/apps/page.tsx'), /Existing user information/)
})
test('Atlas uses existing membership response and hides private company tools from public accounts', () => {
  const workspace = read('src/components/WorkspaceDirectory.tsx')
  assert.match(workspace, /access\?\.owner \|\| access\?\.opoint === 'active'/)
  assert.match(workspace, /product="opoint" title="Atlas"/)
  assert.match(workspace, /\/api\/account-session\/workspace-access/)
  assert.doesNotMatch(workspace, /href="https:\/\/opoint\.otya\.site/)
})
test('legacy media support is intentionally preserved during the retirement notice', () => {
  assert.match(read('src/app/omy-play/page.tsx'), /retirement notice/)
  assert.match(read('src/app/download/omy-play/page.tsx'), /legacy recovery/)
  assert.match(read('src/components/SiteFooter.tsx'), /Legacy Omy Play support/)
})
