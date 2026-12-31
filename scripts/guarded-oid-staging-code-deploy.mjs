import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertSameVersionSurface, singleActiveVersion } from './guarded-oend-code-deploy.mjs'

const sha=/^[a-f0-9]{40}$/
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const account=process.env.CLOUDFLARE_ACCOUNT_ID ?? ''
const token=process.env.CLOUDFLARE_API_TOKEN ?? ''
const previous=process.env.EXPECTED_PREVIOUS_VERSION ?? ''
const source=process.env.REVIEWED_SOURCE_SHA ?? ''
const base='https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/scripts/oid-staging'
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function api(path,method='GET',body) {
  const response=await fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    ...(body===undefined?{}:{body:JSON.stringify(body)})})
  if(!response.ok) throw Error('Staging identity API '+method+' failed: HTTP '+response.status)
  const result=await response.json()
  if(result.success!==true) throw Error('Staging identity API rejected '+method)
  return result.result
}
async function active(){return singleActiveVersion((await api('/deployments?per_page=1')).deployments[0])}
async function promote(version){
  await api('/deployments','POST',{strategy:'percentage',versions:[{version_id:version,percentage:100}]})
  for(let i=0;i<12;i++){if(await active()===version)return;await sleep(5000)}
  throw Error('Version did not activate')
}
async function boundary(){
  const host=await api('/subdomain'), schedule=await api('/schedules')
  if(host.enabled!==false||host.previews_enabled!==false||!Array.isArray(schedule.schedules)||schedule.schedules.length!==0)
    throw Error('Unexpected staging external surface')
}
function isolated(version){
  const bindings=version.resources?.bindings ?? []
  const db=bindings.find(b=>b.name==='AUTH_DB'), kv=bindings.find(b=>b.name==='AUTH_KV')
  if(db?.type!=='d1'||db.id!=='87af7be7-4123-43fa-943a-c3c674b0f5d2'||kv?.type!=='kv_namespace'||kv.namespace_id!=='fc31c873d98e4c099e516a5b4737ad87')
    throw Error('Staging database or namespace binding mismatch')
  const permitted=new Set(['APP_NAME','AUTH_DB','AUTH_JWT_SECRET','AUTH_KV','CLIENT_AUTOMATIC_RECEIPTS_ENABLED','CORS_ORIGIN','EGOSMS_ENABLED','OID_STAGING_ACCESS_TOKEN','OTYA_MCP_OAUTH_ENABLED','OID_STAGING_DASHBOARD_AUTH_ENABLED','OID_STAGING_DASHBOARD_TOKEN','OID_STAGING_OWNER_EMAIL','OID_STAGING_EMAIL_API_KEY'])
  if(bindings.some(b=>!permitted.has(b.name)))throw Error('Unexpected staging binding')
  for(const name of ['EGOSMS_ENABLED','CLIENT_AUTOMATIC_RECEIPTS_ENABLED','OTYA_MCP_OAUTH_ENABLED']){
    if(!bindings.some(b=>b.name===name&&b.type==='plain_text'&&b.text==='false'))throw Error('Unsafe staging execution flag: '+name)
  }
  for(const name of ['AUTH_JWT_SECRET','OID_STAGING_ACCESS_TOKEN']){
    if(!bindings.some(b=>b.name===name&&b.type==='secret_text'))throw Error('Missing staging credential binding '+name)
  }
}
async function main(){
  if(!/^[a-f0-9]{32}$/.test(account)||!token||!sha.test(source)||!uuid.test(previous))throw Error('Missing staging release authorization')
  const config=readFileSync('wrangler.staging.toml','utf8')
  if(!/^name = "oid-staging"$/m.test(config)||!/^main = "src\/staging-entrypoint\.ts"$/m.test(config))throw Error('Wrong staging config')
  if(await active()!==previous)throw Error('Staging version changed; re-review')
  await boundary()
  const before=await api('/versions/'+previous)
  isolated(before)
  const dir=mkdtempSync(join(tmpdir(),'oid-staging-code-'))
  const report=join(dir,'upload.jsonl')
  let candidate
  try{
    const result=spawnSync('npx',['--no-install','wrangler','versions','upload','src/staging-entrypoint.ts','--config','wrangler.staging.toml','--keep-vars','--strict','--tag','oid-staging-'+source.slice(0,12),'--message','Reviewed isolated OID code only'],{env:{...process.env,WRANGLER_OUTPUT_FILE_PATH:report},encoding:'utf8',maxBuffer:32*1024*1024,timeout:600000})
    if(result.error||result.status!==0)throw Error('Staging candidate upload failed; no promotion')
    const uploads=readFileSync(report,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line)).filter(e=>e.type==='version-upload')
    if(uploads.length!==1||!uuid.test(uploads[0].version_id))throw Error('Missing unique staging candidate version')
    candidate=uploads[0].version_id
    let v
    for(let i=0;i<12;i++){try{v=await api('/versions/'+candidate);break}catch(e){if(i===11)throw e;await sleep(5000)}}
    isolated(v)
    assertSameVersionSurface(before,v)
    await boundary()
    if(await active()!==previous)throw Error('Concurrent staging release detected')
    try{await promote(candidate)}catch(e){if(await active()!==candidate)throw e}
    await boundary()
    if(await active()!==candidate)throw Error('Unexpected final version')
    console.log('Staging code-only candidate active: '+candidate+'; rollback '+previous)
  }catch(e){
    if(candidate&&candidate!==previous&&await active()===candidate)await promote(previous)
    throw e
  }finally{rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Staging release failed');process.exitCode=1})
