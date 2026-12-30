import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const sha = /^[0-9a-f]{40}$/
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
function required(value, pattern, name) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('Invalid ' + name)
  return value
}
function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map(key => [key, stable(value[key])]))
  return value
}
const canonical = value => JSON.stringify(stable(value))
function surface(version) {
  const r = version?.resources
  if (!Array.isArray(r?.bindings) || !r.script_runtime || !Array.isArray(r.script?.handlers)) {
    throw new Error('Version is missing resource configuration')
  }
  const bindings = r.bindings.map(b => {
    if (!b?.name || !b?.type) throw new Error('Invalid version binding')
    // The API omits secret_text values; never serialize a credential value.
    return b.type === 'secret_text' ? {name:b.name,type:b.type} : b
  }).sort((a,b) => a.name.localeCompare(b.name))
  if (new Set(bindings.map(b => b.name)).size !== bindings.length) throw new Error('Duplicate version binding')
  const runtime = {...r.script_runtime}
  if (Array.isArray(runtime.compatibility_flags)) runtime.compatibility_flags = [...runtime.compatibility_flags].sort()
  const namedHandlers = (r.script.named_handlers ?? []).map(h => ({
    name:h.name, handlers:[...h.handlers].sort()
  })).sort((a,b) => a.name.localeCompare(b.name))
  return {bindings,runtime,handlers:[...r.script.handlers].sort(),namedHandlers}
}
export function assertSameVersionSurface(previous, candidate) {
  const a = surface(previous), b = surface(candidate)
  if (canonical(a.bindings) !== canonical(b.bindings)) throw new Error('Candidate binding configuration differs; refusing promotion')
  if (canonical(a.runtime) !== canonical(b.runtime)) throw new Error('Candidate runtime configuration differs; refusing promotion')
  if (canonical(a.handlers) !== canonical(b.handlers) || canonical(a.namedHandlers) !== canonical(b.namedHandlers)) {
    throw new Error('Candidate handler surface differs; refusing promotion')
  }
}

export function singleActiveVersion(deployment) {
  const versions = deployment?.versions
  if (!Array.isArray(versions) || versions.length !== 1 || versions[0].percentage !== 100) {
    throw new Error('Expected one fully active version; refusing promotion')
  }
  return required(versions[0].version_id, uuid, 'active version')
}

// This optional, fail-closed AI integration exists in source but was not bound
// to the reviewed live OEnd release. A code-only upload must not add it.
// No other configuration drift is permitted; the version comparison verifies
// the actual resulting surface, not just the local configuration text.
export function codeOnlyConfig(source, liveVersion) {
  if (!/^name = "oend"$/m.test(source)) throw new Error('Unexpected Worker target')
  const liveNames = new Set(surface(liveVersion).bindings.map(b => b.name))
  const optional = /\[\[secrets_store_secrets\]\]\r?\nbinding = "OTYA_O_INTERNAL_ASSIST_TOKEN"\r?\nstore_id = "[0-9a-f]+"\r?\nsecret_name = "OTYA_O_INTERNAL_ASSIST_TOKEN"\r?\n/g
  if (liveNames.has('OTYA_O_INTERNAL_ASSIST_TOKEN')) return source
  const matches = source.match(optional) ?? []
  if (matches.length > 1) throw new Error('Ambiguous optional binding')
  return source.replace(optional, '')
}

async function main() {
  const account = required(process.env.CLOUDFLARE_ACCOUNT_ID, /^[0-9a-f]{32}$/, 'account')
  const token = process.env.CLOUDFLARE_API_TOKEN
  if (!token) throw new Error('Missing scoped deployment credential')
  const previousId = required(process.env.EXPECTED_PREVIOUS_VERSION, uuid, 'rollback version')
  const sourceSha = required(process.env.REVIEWED_SOURCE_SHA, sha, 'source SHA')
  const base = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/scripts/oend'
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
  const folder = mkdtempSync(join(tmpdir(),'otya-code-only-'))
  const report = join(folder,'upload.jsonl')
  const config = 'wrangler.code-only.toml'
  let candidateId
  let configCreated = false
  try {
    writeFileSync(config,codeOnlyConfig(readFileSync('wrangler.toml','utf8'),before),{flag:'wx',mode:0o600})
    configCreated = true
    const result = spawnSync('npx',['--no-install','wrangler','versions','upload','src/production-router.mjs',
      '--config',config,'--keep-vars','--strict','--tag','web-'+sourceSha.slice(0,12),
      '--message','Reviewed OEnd code-only '+sourceSha.slice(0,12)],{
        env:{...process.env,WRANGLER_OUTPUT_FILE_PATH:report},encoding:'utf8',maxBuffer:32*1024*1024,timeout:600000})
    // Do not print the CLI output (it can contain configuration metadata).
    if (result.error || result.status !== 0) throw new Error('Version upload failed; no promotion attempted')
    const events = readFileSync(report,'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
    const upload = events.filter(event => event?.type === 'version-upload')
    if (upload.length !== 1) throw new Error('Expected one uploaded candidate')
    candidateId = required(upload[0].version_id,uuid,'candidate version')
    if (candidateId === previousId) throw new Error('Candidate equals active version')
    assertSameVersionSurface(before, await version(candidateId))
    if (await active() !== previousId) throw new Error('Active version changed during upload')
    console.log('Verified candidate and rollback versions: '+candidateId+' / '+previousId)
    // Do not retry an ambiguous write. Determine actual active version instead.
    try { await promote(candidateId) }
    catch (error) { if (await active() !== candidateId) throw error }
    const smokeEnv = {...process.env,OTYA_VERIFY_RETIRED_MEDIA_V1:'true',OTYA_VERIFY_ATLAS_CANONICAL:'true'}
    delete smokeEnv.CLOUDFLARE_API_TOKEN
    delete smokeEnv.CLOUDFLARE_ACCOUNT_ID
    const health = spawnSync('bash',['scripts/verify-production-smoke.sh'],{
      stdio:'inherit',env:smokeEnv,timeout:360000})
    if (health.error || health.status !== 0) throw new Error('Post-deploy smoke failed')
    if (await active() !== candidateId) throw new Error('Active version changed after verification')
    console.log('OEnd code-only deployment verified: '+sourceSha+' -> '+candidateId)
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
    if (configCreated) rmSync(config,{force:true})
    rmSync(folder,{recursive:true,force:true})
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(e=>{console.error(e instanceof Error ? e.message : 'Code-only release failed');process.exitCode=1})
}
