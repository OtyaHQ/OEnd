import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('public product and company pages lead to real consumer destinations, not an owner admin route', () => {
  const apps = read('src/app/apps/page.tsx')
  const company = read('src/app/company/page.tsx')
  for (const page of [apps, company]) {
    for (const url of ['/shop', 'https://space.otya.site']) assert.ok(page.includes(url), url)
    assert.doesNotMatch(page, /space\.otya\.site\/admin\/ai|opoint\.otya\.site/)
  }
  assert.match(company, /not public software subscriptions/)
  assert.doesNotMatch(company, /name: 'Otya OS'/)
})

test('company account prioritizes private tools without bypassing the membership guard', () => {
  const view = read('src/components/WorkspaceDirectory.tsx')
  assert.ok(view.indexOf('title="Atlas"') < view.indexOf('title="Otya"'))
  assert.match(view, /access\?\.owner \|\| access\?\.opoint === 'active'/)
  assert.equal((view.match(/title="Atlas"/g) ?? []).length, 1)
  assert.doesNotMatch(view, /title="OWeb"/)
  assert.match(view, /channelNote="Web workspace only/)
  assert.match(view, /product="opoint" title="Atlas"/)
  assert.doesNotMatch(view, /Use your installed company app|Use your installed O app/)
  assert.match(view, /ai=\{title === 'O'\}/)
  assert.doesNotMatch(view, /href="https:\/\/opoint\.otya\.site/)
})

test('maintainer entry points prescribe the same four-repository company-only architecture', () => {
  for (const path of ['README.md', 'docs/OTYA_PRODUCT_BOUNDARIES.md', 'docs/architecture/README.md', 'docs/architecture/PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md', 'docs/architecture/REPOSITORY_CONSOLIDATION.md']) {
    const doc = read(path)
    assert.match(doc, /Omy Play/)
    assert.match(doc, /company/i)
    assert.doesNotMatch(doc, /OTYA is one Android media product|into a new private .*OID.* repository|Extract OID source into its own repository/)
  }
})
