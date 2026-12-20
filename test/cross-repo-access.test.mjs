import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkAccess, repositories } from '../scripts/check-cross-repo-access.mjs'

const publicRepo = (url, opts) => {
  const name = url.split('/repos/')[1]
  assert.equal(opts.redirect, 'error')
  assert.equal(opts.headers.Authorization, undefined)
  return { full_name: name, id: repositories[name], owner: { id: 355338870 },
    visibility: 'public', private: false, archived: false, default_branch: 'main' }
}
const fetcher = (mutate = x => x) => async (url, opts) => ({
  ok: true, json: async () => mutate(publicRepo(url, opts)),
})

test('dedicated read token permits validation and existing release gate', async () => {
  assert.deepEqual(await checkAccess(true, () => { throw new Error('must not call') }), { ready: true, release_ready: true })
})
test('both verified public repositories permit validation only', async () => {
  assert.deepEqual(await checkAccess(false, fetcher()), { ready: true, release_ready: false })
})
test('private, archived, renamed, replaced or wrong default branch fails closed', async () => {
  for (const patch of [{ private: true }, { visibility: 'private' }, { archived: true }, { full_name: 'other/Omy' },
    { id: 42 }, { owner: { id: 42 } }, { default_branch: 'dev' }]) {
    assert.deepEqual(await checkAccess(false, fetcher(x => ({ ...x, ...patch }))), { ready: false, release_ready: false })
  }
})
test('API failure or denied access cannot authorize either mode', async () => {
  for (const f of [async () => ({ ok: false }), async () => { throw new Error('network') }]) {
    assert.deepEqual(await checkAccess(false, f), { ready: false, release_ready: false })
  }
})
test('workflow preserves production authority and disables checkout credential persistence', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
  assert.ok(workflow.includes('cross_repo_ready: ${{ steps.cross_repo_access.outputs.release_ready }}'))
  assert.ok(workflow.includes("needs.validate.outputs.cross_repo_ready == 'true'"))
  assert.equal(workflow.match(/token: \$\{\{ secrets\.OTYA_CROSS_REPO_READ_TOKEN \|\| github\.token \}\}/g)?.length, 2)
  assert.ok(workflow.includes('persist-credentials: false'))
})
