import test from 'node:test'
import assert from 'node:assert/strict'
import { publicSupport, SUPPORT_TOPICS, PUBLIC_SUPPORT_PATH } from '../src/lib/public-support.mjs'
import { O_CAPABILITIES } from '../src/lib/o-capabilities.mjs'
import { readFileSync } from 'node:fs'
test('guest guidance needs no account and returns only approved topic data', async () => {
  const r = publicSupport(new Request('https://api.otya.site'+PUBLIC_SUPPORT_PATH))
  assert.equal(r.status, 200)
  const data = await r.json()
  assert.equal(data.mode, 'approved_guidance')
  assert.deepEqual(data.topics, SUPPORT_TOPICS)
  assert.ok(data.topics.some(t => t.answer.includes('app is optional')))
  assert.ok(data.topics.every(t => Object.keys(t).sort().join(',') === 'answer,id,title'))
})
test('public support cannot submit data or invoke operations', async () => {
  const url = 'https://api.otya.site'+PUBLIC_SUPPORT_PATH
  for (const method of ['POST','PUT','DELETE','PATCH']) assert.equal(publicSupport(new Request(url,{method})).status,405)
  assert.equal(await publicSupport(new Request(url,{method:'HEAD'})).text(),'')
  assert.equal(O_CAPABILITIES.guest_guidance.execution,'read_only')
  assert.equal(O_CAPABILITIES.staff_assistance.execution,'draft_only')
  assert.equal(O_CAPABILITIES.owner_operations.execution,'explicit_approval')
  const router = readFileSync(new URL('../src/production-router.mjs', import.meta.url),'utf8')
  assert.match(router,/host === API_HOST && url.pathname === PUBLIC_SUPPORT_PATH/)
})
