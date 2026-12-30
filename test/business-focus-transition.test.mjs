import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('customer hub promotes actual business services without exposing private workspace or media downloads', () => {
  const publicPages = ['src/app/page.tsx', 'src/components/HomeStart.tsx', 'src/components/SiteNav.tsx', 'src/app/apps/page.tsx'].map(read).join('\n')
  assert.match(publicPages, /Otya Client/)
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
test('legacy media is absent from public navigation and all old paths fail closed', () => {
  const footer = read('src/components/SiteFooter.tsx')
  assert.doesNotMatch(footer, /Legacy app support|\/omy-play/)
  assert.doesNotMatch(footer, /\/download\/omy-play|title: 'Services'[^\n]*Omy Play/)
  assert.match(read('src/production-router.mjs'), /isRetiredMediaPath\(url\.pathname\)/)
})


test('public website does not offer customer account sign-in or session probing', () => {
  const paths = ['src/app/page.tsx','src/components/HomeStart.tsx','src/components/SiteNav.tsx','src/components/SiteFooter.tsx','src/app/apps/page.tsx','src/app/shop/page.tsx','src/app/help/page.tsx','src/app/docs/page.tsx','src/app/company/page.tsx','src/app/delete-account/page.tsx'];
  for (const path of paths) {
    assert.doesNotMatch(read(path), /space\.otya\.site|\/api\/account-session\/session|signOutBrowser/, path)
  }
  assert.match(read('src/app/apps/page.tsx'), /verified Otya Client download is not available yet/)
  assert.match(read('src/app/delete-account/page.tsx'), /Email deletion request/)
})



test('public website, footer, app information and sitemap never promote the staff workspace', () => {
  for (const path of ['src/app/page.tsx','src/components/HomeStart.tsx','src/components/SiteNav.tsx','src/components/SiteFooter.tsx','src/app/apps/page.tsx','src/app/shop/page.tsx','src/app/help/page.tsx','src/app/company/page.tsx','src/app/sitemap.ts']) {
    assert.doesNotMatch(read(path), /\\bAtlas\\b|atlas(?:-staging)?\\.otya\\.site|\\/workspace\\/invitations|\\/workspace\\/sign-in/i, path)
  }
})
