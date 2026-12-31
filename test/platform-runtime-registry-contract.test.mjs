import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const registry = JSON.parse(
  readFileSync(new URL('../docs/architecture/platform-runtime-registry.json', import.meta.url), 'utf8'),
)
const cf = registry.cloudflare
const worker = name => cf.workers.find(item => item.name === name)
const resources = (name, type) => worker(name).bindings.filter(b => b.type === type).map(b => b.resource)
const sorted = values => [...values].sort()

test('registry records a dated, sanitized topology and separately dated historical evidence', () => {
  assert.equal(registry.schema_version, 2)
  assert.equal(registry.verified_at, '2027-01-01')
  assert.equal(cf.zone.name, 'otya.site')
  assert.equal(cf.zone.status, 'active')
  assert.equal(cf.edge_security.verified_at, '2026-11-24')
  assert.equal(registry.resend.verified_at, '2026-11-24')
  assert.ok(registry.scope.includes('no account identifiers'))
})

test('canonical product and service names are distinct from immutable runtime identifiers', () => {
  assert.equal(worker('opoint').display_name, 'Atlas API')
  assert.equal(worker('atlas-dashboard-staging').display_name, 'Atlas Web — Staging')
  assert.equal(worker('oid').display_name, 'Otya ID')
  assert.equal(worker('omy'), undefined)
  assert.equal(new Set(cf.workers.map(w => w.display_name)).size, cf.workers.length)
})

test('all nine recorded live workers have direct public previews disabled', () => {
  assert.deepEqual(sorted(cf.workers.map(w => w.name)), sorted([
    'o', 'obackup', 'oend', 'oid', 'opoint', 'oid-staging',
    'atlas-api-staging', 'atlas-dashboard-staging', 'atlas-dashboard',
  ]))
  assert.equal(cf.workers.filter(w => w.environment === 'production').length, 6)
  assert.equal(cf.workers.filter(w => w.environment === 'staging').length, 3)
  for (const w of cf.workers) {
    assert.equal(w.workers_dev, false, w.name)
    assert.equal(w.preview_urls, false, w.name)
  }
})

test('identity and Atlas business data stay isolated by environment', () => {
  assert.deepEqual(sorted(resources('oend', 'service')), sorted(['oid','o','opoint']))
  assert.deepEqual(resources('opoint', 'service'), ['oid'])
  assert.deepEqual(resources('atlas-api-staging', 'service'), ['oid-staging'])
  assert.deepEqual(sorted(resources('atlas-dashboard-staging', 'service')), sorted(['atlas-api-staging','oid-staging']))
  for (const w of cf.workers.filter(w => w.environment === 'staging')) {
    for (const db of resources(w.name, 'd1')) {
      assert.equal(cf.data.d1.find(d => d.name === db).environment, 'staging')
    }
    for (const kv of resources(w.name, 'kv_namespace')) {
      assert.equal(cf.data.kv.find(d => d.name === kv).environment, 'staging')
    }
    for (const service of resources(w.name, 'service')) {
      assert.equal(worker(service).environment, 'staging')
    }
  }
})

test('KV titles are canonical, with in-place rename evidence and exact live bindings', () => {
  assert.deepEqual(sorted(cf.data.kv.map(k => k.name)), sorted([
    'otya-end-production-kv', 'otya-id-production-kv',
    'otya-owner-production-kv', 'otya-id-staging-kv',
  ]))
  for (const k of cf.data.kv) {
    assert.equal(k.id_preserved, true)
    assert.notEqual(k.previous_title, k.name)
    assert.ok(k.bound_workers.length > 0)
  }
  assert.deepEqual(resources('oid', 'kv_namespace'), ['otya-id-production-kv'])
  assert.deepEqual(resources('oid-staging', 'kv_namespace'), ['otya-id-staging-kv'])
})

test('every listed service, D1, KV, R2, queue and workflow binding resolves', () => {
  const catalog = {service:cf.workers, d1:cf.data.d1, kv_namespace:cf.data.kv, r2_bucket:cf.data.r2, queue:cf.data.queues, workflow:cf.data.workflows}
  for (const w of cf.workers) {
    for (const b of w.bindings) {
      if (catalog[b.type]) assert.ok(catalog[b.type].some(r => r.name === b.resource), w.name + ':' + b.name)
    }
  }
})

test('six public domains route to OEnd; Atlas has two separate environment hostnames', () => {
  assert.deepEqual(sorted(cf.custom_domains.filter(x => x.worker === 'oend').map(x => x.hostname)), sorted([
    'otya.site','www.otya.site','api.otya.site','space.otya.site','docs.otya.site','status.otya.site',
  ]))
  const staging = cf.custom_domains.filter(x => x.environment === 'staging')
  assert.deepEqual(staging, [{hostname:'atlas-staging.otya.site', worker:'atlas-dashboard-staging', environment:'staging', access:'owner-restricted staging'}])
  assert.equal(worker(staging[0].worker).environment, 'staging')
  assert.equal(cf.custom_domains.find(x => x.hostname === 'atlas.otya.site').worker, 'atlas-dashboard')
  assert.deepEqual(sorted(resources('atlas-dashboard','service')), sorted(['oid','opoint']))
  assert.equal(cf.data.d1.length, 8)
  assert.ok(cf.data.d1.every(db => !['omy-prod-db','omy-play-prod-db'].includes(db.name)))
  assert.equal(resources('obackup', 'd1').length, 6)
  assert.deepEqual(cf.routes, [])
  assert.equal(worker('omy'), undefined)
  assert.ok(cf.workers.every(w => w.bindings.every(b => b.type !== 'service' || b.resource !== 'omy')))
})

test('queue names, dead-letter relationships and restore gate match observed resources', () => {
  assert.deepEqual(sorted(cf.data.queues.map(q => q.name)), sorted(['oend-push','oend-push-dlq','o-jobs','o-jobs-dlq']))
  for (const q of cf.data.queues.filter(q => q.dead_letter_queue)) {
    assert.equal(q.consumer_count, 1)
    assert.equal(q.producer_count, 1)
    assert.ok(cf.data.queues.some(d => d.name === q.dead_letter_queue))
  }
  assert.equal(cf.data.workflows.find(w => w.name === 'obackup').restore_proof, 'not established by instance counts')
})

test('historical Resend and edge security evidence retains its original scope', () => {
  assert.equal(registry.resend.domain_status, 'verified')
  assert.equal(registry.resend.sending_enabled, true)
  assert.equal(registry.resend.receiving_enabled, false)
  assert.ok(registry.resend.webhook.events.includes('email.bounced'))
  assert.equal(cf.edge_security.tls.minimum_version, '1.2')
  assert.equal(cf.edge_security.tls.hsts.enabled, true)
  assert.equal(cf.edge_security.edge_protection.managed_free_waf.active, true)
  assert.equal(cf.edge_security.edge_protection.sensitive_endpoint_rate_limit.active, true)
})

test('registry contains no account IDs, resource UUIDs, emails or credential values', () => {
  const serialized = JSON.stringify(registry)
  assert.doesNotMatch(serialized, /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i)
  assert.doesNotMatch(serialized, /\b[0-9a-f]{32}\b/i)
  assert.doesNotMatch(serialized, /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i)
  assert.doesNotMatch(serialized, /(?:api[_-]?key|secret[_-]?value|token[_-]?value)\s*[:=]\s*[^\s,]+/i)
})


test('each deployed Worker has observability enabled after Atlas staging diagnostics activation', () => {
  assert.ok(cf.workers.every(w => w.observability_enabled === true))
})


test('custom domain environments agree with the destination Worker', () => {
  for (const d of cf.custom_domains) assert.equal(d.environment, worker(d.worker).environment, d.hostname)
})

test('reverse D1, R2 and KV inventories exactly match direct bindings', () => {
  for (const [type, items] of [['d1',cf.data.d1],['r2_bucket',cf.data.r2],['kv_namespace',cf.data.kv]]) {
    for (const item of items) assert.deepEqual(sorted(item.bound_workers), sorted(cf.workers.filter(w => w.bindings.some(b=>b.type===type&&b.resource===item.name)).map(w=>w.name)), item.name)
  }
})

test('retirement candidates resolve and currently bound historical records are retained', () => {
  const catalog={r2:cf.data.r2,d1:cf.data.d1,worker:cf.workers}
  const review=cf.retirement_review
  assert.ok(review.required_gates.length>=4)
  for (const c of review.candidates) {
    assert.ok(catalog[c.type].some(r=>r.name===c.resource),c.resource)
    assert.ok(['investigate','retain'].includes(c.state))
  }
  for (const d of ['otya-auth-db','otya-store-db','otya-player-releases']) assert.equal(review.candidates.find(c=>c.resource===d).state,'retain')
  assert.equal(review.candidates.find(c=>c.resource==='otya-assets').state,'retain')
})

test('historical runtime recheck records prior counts, isolation and bookmark-only evidence',()=>{
  const check=cf.recheck
  assert.equal(check.verified_at,'2026-12-30')
  assert.equal(check.direct_worker_count,9)
  assert.equal(check.production_worker_count,5)
  assert.equal(check.staging_worker_count,4)
  assert.equal(check.d1_database_count,cf.data.d1.length)
  assert.equal(check.all_d1_have_direct_binding,true)
  assert.ok(cf.data.d1.every(d=>d.bound_workers.length>0))
  assert.ok(Object.values(check.release_gates).every(v=>v===false))
  assert.deepEqual(check.backup_daily_bookmark_runs.map(x=>x.complete),[6,6])
  assert.equal(check.portable_restore_certified,false)
})


test('lean staging uses only isolated identity, API and dashboard resources without a duplicate provider environment', () => {
  const c=cf.consolidation
  assert.equal(c.verified_at,registry.verified_at)
  assert.equal(c.inventory.workers,cf.workers.length)
  assert.equal(c.inventory.production_workers,cf.workers.filter(w=>w.environment==='production').length)
  assert.equal(c.inventory.staging_workers,cf.workers.filter(w=>w.environment==='staging').length)
  assert.equal(c.inventory.worker_custom_domains,cf.custom_domains.length)
  assert.deepEqual(sorted(cf.workers.filter(w=>w.environment==='staging').map(w=>w.name)),sorted(c.minimum_staging.workers))
  assert.deepEqual(sorted(cf.data.d1.filter(d=>d.environment==='staging').map(d=>d.name)),sorted(c.minimum_staging.d1))
  assert.deepEqual(sorted(cf.data.kv.filter(d=>d.environment==='staging').map(d=>d.name)),sorted(c.minimum_staging.kv))
  for (const w of cf.workers.filter(w=>w.environment==='staging')) {
    assert.ok(w.bindings.every(b=>!['r2_bucket','queue','workflow'].includes(b.type)),w.name)
  }
  assert.equal(worker('atlas-quickteller-staging-ingress'),undefined)
  assert.ok(cf.retirement_review.retired.some(x=>x.resource==='atlas-quickteller-staging-ingress'&&x.state==='retired'))
  assert.equal(c.release_evidence.native_staging_oid_live,false)
  assert.equal(c.release_evidence.full_v1_certified,false)
})
