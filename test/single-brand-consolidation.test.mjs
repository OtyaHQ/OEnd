import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
test('Otya customer account prioritizes account/security and collapses legacy media recovery', () => {
  const space = read('src/app/space/page.tsx')
  assert.match(space, /<details[\s\S]*?<summary[^>]*>Legacy Omy Play data/)
  assert.doesNotMatch(space, /<SpaceCard title="Omy Play/)
  assert.match(space, /<SpaceCard title="Account & security"/)
  assert.match(space, /<WorkspaceDirectory\s*\/>/)
  assert.doesNotMatch(space, /https:\/\/t\.me\/otyaplayer/)
})
test('active brand remains shared while legacy recovery artwork remains compatible', () => {
  const mark = read('src/components/OtyaBrandMark.tsx')
  assert.match(mark, /product === 'omy-play' \? '\/otya-product-omy-play\.webp' : '\/otya-app-icon\.webp'/)
  assert.doesNotMatch(mark, /otya-product-(opoint|oid|ohub|otya-os)\.webp/)
  assert.match(read('docs/architecture/OTYA_SINGLE_BRAND_AND_CONSOLIDATION.md'), /Three active repositories/)
})
