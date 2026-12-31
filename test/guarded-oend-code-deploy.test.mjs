import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assertSameVersionSurface, singleActiveVersion, codeOnlyConfig } from '../scripts/guarded-oend-code-deploy.mjs'

const fixture = () => ({resources:{
  bindings:[{type:'secret_text',name:'TOKEN'},{type:'plain_text',name:'FLAG',text:'false'},
    {type:'service',name:'AUTH',service:'oid'},{type:'d1',name:'DB',database_id:'db'}],
  script_runtime:{compatibility_date:'2026-11-09',compatibility_flags:['a','b'],assets:{base_path:'/'}},
  script:{handlers:['fetch','scheduled'],named_handlers:[{name:'Workflow',handlers:['run']}]}
}})
test('code-only guard accepts equivalent surface ordering but rejects changed bindings and runtime',()=>{
  const before = fixture(), after = fixture()
  after.resources.bindings.reverse()
  after.resources.script_runtime.compatibility_flags.reverse()
  after.resources.script.handlers.reverse()
  assert.doesNotThrow(()=>assertSameVersionSurface(before,after))
  for(const change of [
    v=>v.resources.bindings.pop(),
    v=>v.resources.bindings.find(x=>x.name==='FLAG').text='true',
    v=>v.resources.bindings.find(x=>x.name==='AUTH').service='oid-staging',
    v=>v.resources.bindings.find(x=>x.name==='DB').database_id='other',
    v=>v.resources.script_runtime.assets.base_path='/new',
    v=>v.resources.script.handlers.pop()
  ]) {
    const altered=fixture();change(altered)
    assert.throws(()=>assertSameVersionSurface(before,altered),/refusing promotion/)
  }
})
test('only a single exact 100-percent active rollback version is accepted',()=>{
  const id='7ca2f15f-f943-466d-8eed-22322348ecf2'
  assert.equal(singleActiveVersion({versions:[{version_id:id,percentage:100}]}),id)
  assert.throws(()=>singleActiveVersion({versions:[{version_id:id,percentage:50}]}))
  assert.throws(()=>singleActiveVersion({versions:[{version_id:'invalid',percentage:100}]}))
})
test('code-only config omits only known absent optional AI binding',()=>{
  const optional='[[secrets_store_secrets]]\nbinding = "OTYA_O_INTERNAL_ASSIST_TOKEN"\nstore_id = "abcdef"\nsecret_name = "OTYA_O_INTERNAL_ASSIST_TOKEN"\n'
  const input='name = "oend"\n'+optional+'[[services]]\nbinding = "AUTH"\nservice = "oid"\n'
  assert.equal(codeOnlyConfig(input,fixture()),input.replace(optional,''))
  const present=fixture();present.resources.bindings.push({name:'OTYA_O_INTERNAL_ASSIST_TOKEN',type:'secrets_store_secret'})
  assert.equal(codeOnlyConfig(input,present),input)
  assert.throws(()=>codeOnlyConfig(input.replace('"oend"','"oid"'),fixture()))
})
test('code-only workflow is explicit, main-only, and never executes the multi-runtime deployment',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/deploy-oend-code-only.yml',import.meta.url),'utf8')
  assert.match(workflow,/workflow_dispatch:/)
  assert.match(workflow,/github\.ref == 'refs\/heads\/main'/)
  assert.match(workflow,/DEPLOY-OEND-CODE/)
  assert.match(workflow,/git -C guard merge-base --is-ancestor/)
  assert.match(workflow,/environment: production/)
  assert.doesNotMatch(workflow,/npm run deploy\b|wrangler secret|d1 migrations apply|sync-production-kv|triggers deploy/)
  const guard=readFileSync(new URL('../scripts/guarded-oend-code-deploy.mjs',import.meta.url),'utf8')
  assert.match(guard,/assertSameVersionSurface\(before, await version\(candidateId\)\)/)
  assert.match(guard,/if \(await active\(\) !== previousId\)/)
  assert.match(guard,/if \(current === candidateId\)/)
  assert.match(guard,/await promote\(previousId\)/)
})
