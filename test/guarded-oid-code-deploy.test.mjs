import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assertIdentityGates,assertIdentityExternalSurface,assertIdentityConfig} from '../scripts/guarded-oid-code-deploy.mjs'
const fixture=()=>({resources:{bindings:Object.entries({EGOSMS_ENABLED:'false',OID_SHARED_PHONE_VERIFICATION_ENABLED:'false',EGOSMS_MONITOR_ENABLED:'true',OTYA_MCP_OAUTH_ENABLED:'false'}).map(([name,text])=>({name,text,type:'plain_text'}))}})
test('each gate is exact, fail closed and unique',()=>{
  assert.doesNotThrow(()=>assertIdentityGates(fixture()))
  for(let i=0;i<4;i++){
    const changed=fixture();changed.resources.bindings[i].text='unexpected';assert.throws(()=>assertIdentityGates(changed))
    const lost=fixture();lost.resources.bindings.splice(i,1);assert.throws(()=>assertIdentityGates(lost))
    const duplicated=fixture();duplicated.resources.bindings.push(duplicated.resources.bindings[i]);assert.throws(()=>assertIdentityGates(duplicated))
  }
})
test('private previews and hourly schedule cannot change',()=>{
  const host={enabled:false,previews_enabled:false},schedule={schedules:[{cron:'0 * * * *'}]}
  assert.doesNotThrow(()=>assertIdentityExternalSurface(host,schedule))
  assert.throws(()=>assertIdentityExternalSurface({...host,enabled:true},schedule))
  assert.throws(()=>assertIdentityExternalSurface({...host,previews_enabled:true},schedule))
  assert.throws(()=>assertIdentityExternalSurface(host,{schedules:[]}))
  assert.throws(()=>assertIdentityExternalSurface(host,{schedules:[{cron:'* * * * *'}]}))
})
test('scope limited to identity entrypoint, not Atlas or OEnd',()=>{
  const config='name = "oid"\nmain = "src/production-entrypoint-miniapp.ts"\n'
  assert.doesNotThrow(()=>assertIdentityConfig(config))
  assert.throws(()=>assertIdentityConfig(config.replace('"oid"','"oend"')))
  assert.throws(()=>assertIdentityConfig(config.replace('production-entrypoint-miniapp','other')))
})
test('release workflow is manual, pinned, builds without credentials and has no migration or secret writes',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/deploy-oid-code-only.yml',import.meta.url),'utf8')
  assert.match(workflow,/workflow_dispatch:/)
  assert.match(workflow,/DEPLOY-OID-CODE/)
  assert.match(workflow,/github\.ref == 'refs\/heads\/main'/)
  assert.match(workflow,/environment: production/)
  assert.match(workflow,/working-directory: candidate\/auth-worker/)
  assert.doesNotMatch(workflow,/d1 migrations apply|wrangler secret|triggers deploy|npm run deploy\b/)
  const guard=readFileSync(new URL('../scripts/guarded-oid-code-deploy.mjs',import.meta.url),'utf8')
  assert.match(guard,/workers\/scripts\/oid/)
  assert.match(guard,/assertSameVersionSurface\(before, candidate\)/)
  assert.match(guard,/if \(current === candidateId\)/)
  assert.match(guard,/await promote\(previousId\)/)
})
