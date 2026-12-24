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
  assert.equal(registry.verified_at, '2026-12-25')
  assert.equal(cf.zone.name, 'otya.site')
  assert.equal(cf.zone.status, 'active')
  assert.equal(cf.edge_security.verified_at, '2026-11-24')
  assert.equal(registry.resend.verified_at, '2026-11-24')
  assert.ok(registry.scope.includes('no account identifiers'))
})

test('canonical product and service names are distinct from immutable runtime identifiers', () => {
  assert.equal(worker('opoint').display_name, 'Atlas API')
  assert.equal(worker('opoint-dashboard-staging').display_name, 'Atlas Web — Staging')
  assert.equal(worker('oid').display_name, 'Otya ID')
  assert.match(worker('omy').display_name, /^Legacy /)
  assert.equal(new Set(cf.workers.map(w => w.display_name)).size, cf.workers.length)
})

test('all ten live workers have direct public previews disabled', () => {
  assert.deepEqual(sorted(cf.workers.map(w => w.name)), sorted([
    'o', 'obackup', 'oend', 'oid', 'omy', 'opoint', 'oid-staging',
    'opoint-api-staging', 'opoint-dashboard-staging', 'opoint-quickteller-staging-ingress',
  ]))
  assert.equal(cf.workers.filter(w => w.environment === 'production').length, 6)
  assert.equal(cf.workers.filter(w => w.environment === 'staging').length, 4)
  for (const w of cf.workers) {
    assert.equal(w.workers_dev, false, w.name)
    assert.equal(w.preview_urls, false, w.name)
  }
})

test('identity and Atlas business data stay isolated by environment', () => {
  assert.deepEqual(sorted(resources('oend', 'service')), sorted(['oid','o','opoint']))
  assert.deepEqual(resources('opoint', 'service'), ['oid'])
  assert.deepEqual(resources('opoint-api-staging', 'service'), ['oid-staging'])
  assert.deepEqual(sorted(resources('opoint-dashboard-staging', 'service')), sorted(['opoint-api-staging','oid-staging']))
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

test('only the verified six public domains route to OEnd; no direct legacy override', () => {
  assert.deepEqual(sorted(cf.custom_domains.map(x => x.hostname)), sorted([
    'otya.site','www.otya.site','api.otya.site','space.otya.site','docs.otya.site','status.otya.site',
  ]))
  assert.ok(cf.custom_domains.every(x => x.worker === 'oend' && x.environment === 'production'))
  assert.deepEqual(cf.routes, [])
  assert.deepEqual(worker('omy').bindings, [])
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
