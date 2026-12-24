import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkAccess, repositories } from '../scripts/check-cross-repo-access.mjs'

const closed = { ready: false, release_ready: false }
const repo = name => ({ full_name: name, id: repositories[name], owner: { id: 355338870 },
  visibility: 'public', private: false, archived: false, default_branch: 'main' })
const goodRef = { ref: 'refs/heads/main', object: { type: 'commit', sha: 'a'.repeat(40) } }
function fetcher({ token = '', patch = {}, ref = goodRef, denyBranch = false, calls = [] } = {}) {
  return async (url, opts) => {
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.headers.Authorization, token ? `Bearer ${token}` : undefined)
    const name = url.split('/repos/')[1].replace(/\/git\/ref\/heads\/main$/, '')
    assert.ok(Object.hasOwn(repositories, name))
    calls.push(url)
    if (url.endsWith('/git/ref/heads/main')) {
      return { ok: !denyBranch, json: async () => ref }
    }
    return { ok: true, json: async () => ({ ...repo(name), ...patch }) }
  }
}
test('dedicated token proves access to the active canonical ref before release', async () => {
  const calls = []
  assert.deepEqual(await checkAccess('test-read-token', fetcher({ token: 'test-read-token', calls })), { ready: true, release_ready: true })
  assert.equal(calls.length, 2)
})
test('verified private repositories work only with a dedicated credential', async () => {
  const patch = { private: true, visibility: 'private' }
  assert.deepEqual(await checkAccess('test-read-token', fetcher({ token: 'test-read-token', patch })), { ready: true, release_ready: true })
  assert.deepEqual(await checkAccess('', fetcher({ patch })), closed)
})
test('verified public Atlas repository permits validation only', async () => {
  assert.deepEqual(await checkAccess('', fetcher()), { ready: true, release_ready: false })
})
test('inconsistent visibility, archived, renamed, replaced or wrong default branch fails closed', async () => {
  for (const patch of [{ private: true }, { visibility: 'private' }, { archived: true }, { full_name: 'other/OPoint' },
    { id: 42 }, { owner: { id: 42 } }, { default_branch: 'dev' }]) {
    assert.deepEqual(await checkAccess('', fetcher({ patch })), closed)
    assert.deepEqual(await checkAccess('test-read-token', fetcher({ token: 'test-read-token', patch })), closed)
  }
})
test('API failure or denied access cannot authorize either mode, including with a token', async () => {
  for (const f of [async () => ({ ok: false }), async () => { throw new Error('network') }]) {
    assert.deepEqual(await checkAccess('', f), closed)
    assert.deepEqual(await checkAccess('test-read-token', f), closed)
  }
  assert.deepEqual(await checkAccess('test-read-token', fetcher({ token: 'test-read-token', denyBranch: true })), closed)
})
test('a malformed, incorrect or non-commit ref cannot authorize a release', async () => {
  for (const ref of [{ ...goodRef, ref: 'refs/heads/dev' }, { ...goodRef, object: { type: 'tag', sha: 'a'.repeat(40) } },
    { ...goodRef, object: { type: 'commit', sha: 'invalid' } }]) {
    assert.deepEqual(await checkAccess('test-read-token', fetcher({ token: 'test-read-token', ref })), closed)
  }
})
test('workflow preserves production authority and disables checkout credential persistence', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
  assert.ok(workflow.includes('cross_repo_ready: ${{ steps.cross_repo_access.outputs.release_ready }}'))
  assert.ok(workflow.includes("needs.validate.outputs.cross_repo_ready == 'true'"))
  assert.equal(workflow.match(/token: \$\{\{ secrets\.OTYA_CROSS_REPO_READ_TOKEN \|\| github\.token \}\}/g)?.length, 1)
  assert.ok(workflow.includes('persist-credentials: false'))
})


test('production checkouts use the dedicated read-only credential and exact validated commit', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
  for (const [job, repo, output, variable, path] of [
    ['deploy-opoint','Atlas-Otya','opoint_sha','OPOINT_SHA','release/OPoint'],
  ]) {
    const start = workflow.indexOf('  ' + job + ':\n')
    assert.ok(start >= 0)
    const rest = workflow.slice(start + 1)
    const end = rest.search(/\n  [a-z][a-z-]+:\n/)
    const block = end === -1 ? rest : rest.slice(0, end)
    assert.ok(block.includes('repository: OtyaHQ/' + repo))
    assert.ok(block.includes('ref: ${{ needs.validate.outputs.' + output + ' }}'))
    assert.ok(block.includes('token: ${{ secrets.OTYA_CROSS_REPO_READ_TOKEN }}'))
    assert.ok(block.includes('persist-credentials: false'))
    assert.ok(block.includes('path: ' + path))
    assert.ok(block.includes('[[ "$' + variable + '" =~ ^[a-f0-9]{40}$ ]]'))
    assert.ok(block.includes('test "$(git rev-parse HEAD)" = "$' + variable + '"'))
    assert.ok(block.indexOf('[[ "$' + variable) < block.indexOf('repository: OtyaHQ/'))
    assert.ok(block.indexOf('test "$(git rev-parse HEAD)"') < block.indexOf('wrangler@'))
    assert.doesNotMatch(block, /git fetch|git init|\|\| github\.token/)
  }
})

test('Opoint validates and releases outside the controller dependency and PostCSS search path', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
  assert.ok(workflow.includes('cp -a -- "$GITHUB_WORKSPACE/validation/OPoint" "$ISOLATED"'))
  assert.ok(workflow.includes('cp -a -- "$GITHUB_WORKSPACE/release/OPoint" "$ISOLATED"'))
  assert.ok(workflow.includes('ISOLATED="$RUNNER_TEMP/otya-opoint-validation"'))
  assert.ok(workflow.includes('ISOLATED="$RUNNER_TEMP/otya-opoint-release"'))
  assert.ok(workflow.includes('test "$(git -C "$ISOLATED" rev-parse HEAD)" = "$OPOINT_SHA"'))
  assert.equal(workflow.match(/working-directory: \$\{\{ runner\.temp \}\}\/otya-opoint-validation/g)?.length, 1)
  assert.equal(workflow.match(/working-directory: \$\{\{ runner\.temp \}\}\/otya-opoint-release/g)?.length, 4)
  assert.doesNotMatch(workflow, /working-directory: (?:validation|release)\/OPoint/)
})
test('production probes do not print arbitrary upstream bodies or response headers into CI', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
  const verify = workflow.slice(workflow.indexOf('  verify-production:\n'))
  assert.ok(verify.includes('bash scripts/verify-production-smoke.sh'))
  const smoke = readFileSync(new URL('../scripts/verify-production-smoke.sh', import.meta.url), 'utf8')
  assert.doesNotMatch(smoke, /head -c|cat "\$headers"/)
  assert.ok(smoke.includes('--output /dev/null'))
  assert.ok(smoke.includes('Production smoke test failed'))
})
