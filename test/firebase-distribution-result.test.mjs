import test from 'node:test'
import assert from 'node:assert/strict'
import { distributeFirebaseTestBuild, describeFirebaseDistribution } from '../src/lib/firebase-distribution-result.mjs'
const parent = 'projects/123/apps/1:123:android:abc'
const release = parent + '/releases/r1'
const operation = release + '/operations/o1'
const input = { parent, accessToken: 'fake', apkBody: 'test', fileName: 'test.apk', releaseNotes: 'Notes', testers: ['test@example.test'] }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
const done = { done: true, response: { release: { name: release } } }
function run(replies, options = {}) {
  const calls = []
  return distributeFirebaseTestBuild({ ...input, ...options }, async (url, init) => {
    calls.push([url, init])
    assert.equal(init.redirect, 'error')
    if (!replies.length) throw new Error('unexpected request')
    const reply = replies.shift()
    if (reply instanceof Error) throw reply
    return reply
  }, async () => {}).then(result => ({ result, calls }))
}
test('pending upload cannot count as a completed mirror', async () => {
  const { result, calls } = await run([json({ name: operation }), json({}, 503)])
  assert.equal(result.status, 'upload-pending')
  assert.equal(result.mirrored, false)
  assert.equal(calls.length, 2)
  assert.equal(describeFirebaseDistribution(result), 'upload-pending')
})
test('wrong operation and release scope are rejected without following provider paths', async () => {
  for (const body of [{ name: 'projects/999/apps/other/releases/r/operations/o' }, { done: true, response: { release: { name: release + '/../other' } } }]) {
    const { result, calls } = await run([json(body)])
    assert.equal(result.status, 'upload-unconfirmed')
    assert.equal(calls.length, 1)
  }
})
test('completed upload does not imply accepted tester invitation or release notes', async () => {
  const { result, calls } = await run([json({ name: operation }), json(done), json({}, 403), json({}, 400)])
  assert.equal(result.mirrored, true)
  assert.equal(result.notesStatus, 'rejected')
  assert.equal(result.distributionStatus, 'rejected')
  assert.equal(result.testersRequested, 1)
  assert.equal(result.testersAccepted, null)
  assert.match(describeFirebaseDistribution(result), /tester distribution: rejected/)
  assert.equal(calls.length, 4)
})
test('tester acceptance is distinguished from inbox delivery', async () => {
  const { result } = await run([json(done), json({}), json({})])
  assert.equal(result.distributionStatus, 'accepted')
  assert.equal(result.testersAccepted, 1)
  assert.doesNotMatch(describeFirebaseDistribution(result), /delivered/)
})
test('ambiguous tester timeout is not retried', async () => {
  const { result, calls } = await run([json(done), json({}), new Error('network')])
  assert.equal(result.distributionStatus, 'unconfirmed')
  assert.equal(calls.length, 3)
})
test('no tester configuration never sends invitations', async () => {
  const { result, calls } = await run([json(done), json({})], { testers: [] })
  assert.equal(result.distributionStatus, 'not-requested')
  assert.equal(calls.length, 2)
})
test('completed operation with provider error fails without exposing provider text', async () => {
  const { result, calls } = await run([json({ done: true, error: { message: 'private provider details' } })])
  assert.equal(result.status, 'upload-failed')
  assert.equal(result.mirrored, false)
  assert.equal(calls.length, 1)
  assert.doesNotMatch(JSON.stringify(result), /private/)
})
