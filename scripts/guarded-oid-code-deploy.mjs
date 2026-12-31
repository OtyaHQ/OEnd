import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { assertSameVersionSurface, singleActiveVersion } from './guarded-oend-code-deploy.mjs'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const sha = /^[0-9a-f]{40}$/
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
function required(value, pattern, name) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('Invalid ' + name)
  return value
}

export function assertIdentityGates(version) {
  const bindings = version?.resources?.bindings
  if (!Array.isArray(bindings)) throw new Error('Missing identity bindings')
  for (const [name,text] of Object.entries({
    EGOSMS_ENABLED:'false',
    OID_SHARED_PHONE_VERIFICATION_ENABLED:'false',
    EGOSMS_MONITOR_ENABLED:'true',
    OTYA_MCP_OAUTH_ENABLED:'false',
  })) {
    const matches = bindings.filter(b=>b.name===name)
    if (matches.length!==1 || matches[0].type!=='plain_text' || matches[0].text!==text) {
      throw new Error('Unexpected identity rollout gate: '+name)
    }
  }
}

export function assertIdentityExternalSurface(host, scheduled) {
  if (host?.enabled!==false || host?.previews_enabled!==false) throw new Error('OID public Worker preview must remain disabled')
  if (!Array.isArray(scheduled?.schedules) || scheduled.schedules.length!==1 || scheduled.schedules[0]?.cron!=='0 * * * *') {
    throw new Error('OID schedule differs from approved baseline')
  }
}

export function assertIdentityConfig(source) {
  if (!/^name = "oid"$/m.test(source) || !/^main = "src\/production-entrypoint-miniapp\.ts"$/m.test(source)) {
    throw new Error('Unexpected OID Worker target or entry point')
  }
}

async function main() {
  const account = required(process.env.CLOUDFLARE_ACCOUNT_ID, /^[0-9a-f]{32}$/, 'account')
  const token = process.env.CLOUDFLARE_API_TOKEN
  if (!token) throw new Error('Missing production deployment credential')
  const previousId = required(process.env.EXPECTED_PREVIOUS_VERSION, uuid, 'rollback version')
  const sourceSha = required(process.env.REVIEWED_SOURCE_SHA, sha, 'source SHA')
  const base = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/scripts/oid'
  async function api(path, method = 'GET', body) {
    const response = await fetch(base + path, {method, redirect:'error', signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      ...(body === undefined ? {} : {body:JSON.stringify(body)})})
    if (!response.ok) throw new Error('Cloudflare ' + method + ' failed (HTTP ' + response.status + ')')
    const data = await response.json()
    if (data.success !== true) throw new Error('Cloudflare rejected ' + method)
    return data.result
  }
  async function active() {
    const list = await api('/deployments?per_page=1')
    return singleActiveVersion(list?.deployments?.[0])
  }
  async function version(id) {
    for (let i=0;i<12;i++) {
      try { return await api('/versions/'+id) }
      catch (error) { if (i === 11) throw error; await sleep(10000) }
    }
  }
  async function waitActive(id) {
    for (let i=0;i<12;i++) {
      if (await active() === id) return
      await sleep(5000)
    }
    throw new Error('Expected version did not become active')
  }
  async function promote(id) {
    await api('/deployments','POST',{strategy:'percentage',versions:[{version_id:id,percentage:100}]})
    await waitActive(id)
  }
  if (await active() !== previousId) throw new Error('Active version changed; re-review required')
  const before = await version(previousId)
  assertIdentityGates(before)
  async function externalSurface() {
    assertIdentityExternalSurface(await api('/subdomain'), await api('/schedules'))
  }
  await externalSurface()
  function smoke() {
    const env = {...process.env,OTYA_VERIFY_RETIRED_MEDIA_V1:'true',OTYA_VERIFY_ATLAS_CANONICAL:'true'}
    delete env.CLOUDFLARE_API_TOKEN
    delete env.CLOUDFLARE_ACCOUNT_ID
    const health = spawnSync('bash',['../scripts/verify-production-smoke.sh'],{
      stdio:'inherit',env,timeout:360000})
    if (health.error || health.status !== 0) throw new Error('Public acceptance smoke failed')
  }
  // Establish the pre-release baseline before any upload or promotion.
  smoke()
  const folder = mkdtempSync(join(tmpdir(),'otya-oid-code-only-'))
  const report = join(folder,'upload.jsonl')
  const config = 'wrangler.toml'
  let candidateId
  try {
    assertIdentityConfig(readFileSync(config,'utf8'))
    if (await active() !== previousId) throw new Error('Active version changed before upload')
    const result = spawnSync('npx',['--no-install','wrangler','versions','upload','src/production-entrypoint-miniapp.ts',
      '--config',config,'--keep-vars','--strict','--tag','oid-'+sourceSha.slice(0,12),
      '--message','Reviewed OID code-only '+sourceSha.slice(0,12)],{
        env:{...process.env,WRANGLER_OUTPUT_FILE_PATH:report},encoding:'utf8',maxBuffer:32*1024*1024,timeout:600000})
    // Do not print the CLI output (it can contain configuration metadata).
    if (result.error || result.status !== 0) throw new Error('Version upload failed; no promotion attempted')
    const events = readFileSync(report,'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
    const upload = events.filter(event => event?.type === 'version-upload')
    if (upload.length !== 1) throw new Error('Expected one uploaded candidate')
    candidateId = required(upload[0].version_id,uuid,'candidate version')
    if (candidateId === previousId) throw new Error('Candidate equals active version')
    const candidate = await version(candidateId)
    assertIdentityGates(candidate)
    assertSameVersionSurface(before, candidate)
    await externalSurface()
    if (await active() !== previousId) throw new Error('Active version changed during upload')
    console.log('Verified candidate and rollback versions: '+candidateId+' / '+previousId)
    // Do not retry an ambiguous write. Determine actual active version instead.
    try { await promote(candidateId) }
    catch (error) { if (await active() !== candidateId) throw error }
    smoke()
    await externalSurface()
    if (await active() !== candidateId) throw new Error('Active version changed after verification')
    console.log('OID code-only deployment verified: '+sourceSha+' -> '+candidateId)
  } catch (error) {
    if (candidateId) {
      const current = await active()
      if (current === candidateId) {
        console.error('Candidate failed; restoring the previously reviewed code version')
        await promote(previousId)
        console.error('Rollback version restored: '+previousId)
      } else if (current !== previousId) {
        console.error('Concurrent deployment detected; no rollback attempted')
      }
    }
    throw error
  } finally {
    rmSync(folder,{recursive:true,force:true})
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(e=>{console.error(e instanceof Error ? e.message : 'Code-only release failed');process.exitCode=1})
}

