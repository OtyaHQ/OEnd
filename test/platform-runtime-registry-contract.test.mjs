import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const registry = JSON.parse(
  readFileSync(new URL('../docs/architecture/platform-runtime-registry.json', import.meta.url), 'utf8'),
)

test('platform registry records a dated, sanitized live audit', () => {
  assert.equal(registry.schema_version, 1)
  assert.equal(registry.verified_at, '2026-11-24')
  assert.equal(registry.cloudflare.zone.status, 'active')
  assert.equal(registry.cloudflare.zone.name, 'otya.site')
  assert.ok(registry.scope.includes('no account identifiers'))
})

test('all live Workers are private from workers.dev and preview URLs', () => {
  assert.deepEqual(
    registry.cloudflare.workers.map(worker => worker.name).sort(),
    ['o', 'obackup', 'oend', 'oid', 'omy', 'opoint'],
  )
  for (const worker of registry.cloudflare.workers) {
    assert.equal(worker.workers_dev, false, worker.name)
    assert.equal(worker.preview_urls, false, worker.name)
    assert.equal(worker.observability.logs, true, worker.name)
    assert.equal(worker.observability.traces, true, worker.name)
  }
})

test('gateway and product service bindings preserve identity boundaries', () => {
  const worker = name => registry.cloudflare.workers.find(item => item.name === name)
  assert.deepEqual(worker('oend').bindings.services.sort(), ['oid', 'o', 'omy', 'opoint'].sort())
  assert.deepEqual(worker('omy').bindings.services, ['oid'])
  assert.deepEqual(worker('opoint').bindings.services, ['oid'])
  assert.deepEqual(worker('opoint').bindings.execution_flags, { payment: false, provider: false })
})

test('live domain list and legacy Omy API route are not confused with target topology', () => {
  const domains = registry.cloudflare.custom_domains.map(item => item.hostname)
  assert.ok(domains.includes('otya.site'))
  assert.ok(domains.includes('api.otya.site'))
  assert.ok(!domains.includes('opoint.otya.site'))
  assert.ok(!domains.includes('omy.otya.site'))
  assert.ok(registry.cloudflare.known_gaps.some(item => item.includes('No deployed oweb Worker')))
  assert.ok(registry.cloudflare.routes.some(item =>
    item.pattern === 'api.otya.site/omy-play*' &&
    item.worker === 'omy' &&
    item.classification.includes('compatibility route'),
  ))
})

test('backup and release queues retain explicit safety gates', () => {
  const queues = registry.cloudflare.data.queues
  const release = queues.find(item => item.name === 'otya-release-events')
  assert.equal(release.consumer, null)
  assert.ok(release.status.includes('intake must be idempotent'))
  const backup = registry.cloudflare.data.workflows.find(item => item.name === 'obackup')
  assert.equal(backup.restore_proof, 'not established by instance counts')
})

test('Resend domain and delivery event posture are represented without secrets', () => {
  assert.equal(registry.resend.domain_status, 'verified')
  assert.equal(registry.resend.sending_enabled, true)
  assert.equal(registry.resend.receiving_enabled, false)
  assert.equal(registry.resend.webhook.status, 'enabled')
  assert.ok(registry.resend.webhook.events.includes('email.bounced'))
})

test('live edge security posture is accurately represented', () => {
  const edge = registry.cloudflare.edge_security
  assert.equal(edge.tls.minimum_version, '1.2')
  assert.equal(edge.tls.tls_1_3, 'on')
  assert.equal(edge.tls.always_use_https, 'on')
  assert.equal(edge.tls.hsts.enabled, true)
  assert.equal(edge.tls.hsts.include_subdomains, true)
  assert.equal(edge.edge_protection.managed_free_waf.active, true)
  assert.equal(edge.edge_protection.otya_custom_waf.active, true)
  assert.equal(edge.edge_protection.sensitive_endpoint_rate_limit.active, true)
  assert.equal(edge.edge_protection.ddos_l7_managed_ruleset, 'active')
  assert.equal(edge.tls.mode, 'Full')
  assert.ok(edge.findings.some(item => item.includes('Full (strict)')))
  assert.ok(edge.findings.some(item => item.includes('DMARC remains p=none')))
})

test('registry contains no account IDs, resource UUIDs, emails or credential values', () => {
  const serialized = JSON.stringify(registry)
  assert.doesNotMatch(serialized, /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i)
  assert.doesNotMatch(serialized, /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i)
  assert.doesNotMatch(serialized, /(?:api[_-]?key|secret[_-]?value|token[_-]?value)\s*[:=]\s*[^\s,]+/i)
})
