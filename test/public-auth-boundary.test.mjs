import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dispatchLegacyPublicAuth, restrictedPublicAuthPath } from '../src/lib/public-auth-policy.mjs'
import { dispatchVersionedApiRequest, resolveVersionedApiRoute } from '../src/lib/api-gateway.mjs'

const privatePaths = [
  '/auth/mcp/verify',
  '/auth/mcp/consent/context',
  '/auth/mcp/consent/respond',
  '/auth/mcp/clients',
  '/auth/mcp/clients/example',
  '/auth/mcp/grants',
  '/auth/mcp/grants/example',
  '/auth/mcp/future-private-endpoint',
  '/auth/.well-known/oauth-authorization-server',
  '/auth/phone/request',
  '/auth/phone/verify',
]
const request = path => new Request('https://api.otya.site' + path, {
  headers: { Authorization: 'Bearer fixture', 'X-Otya-Service': 'fixture', 'X-Otya-Session-Refresh': 'fixture' },
})
const binding = { async fetch() { throw new Error('private route must never be forwarded') } }
const forward = async (service, req) => service.fetch(req)

test('both public API aliases enforce the same private identity boundary', async () => {
  for (const path of privatePaths) {
    for (const variant of [path, path + '/', path.replace('/auth/', '/auth//')]) {
      assert.equal(restrictedPublicAuthPath(variant), true, variant)
      assert.equal(resolveVersionedApiRoute('/v1' + variant), null, variant)
      const direct = await dispatchLegacyPublicAuth(request(variant), binding, forward)
      const versioned = await dispatchVersionedApiRequest(request('/v1' + variant), { AUTH: binding })
      assert.equal(direct.status, 404, variant)
      assert.equal(versioned.status, 404, variant)
      assert.match(direct.headers.get('cache-control'), /no-store/)
      assert.match(versioned.headers.get('cache-control'), /no-store/)
    }
  }
  const retired = await dispatchLegacyPublicAuth(request('/auth/phone/request'), binding, forward)
  assert.equal((await retired.json()).code, 'OPOINT_PHONE_VERIFICATION_ONLY')
})

test('supported authentication and public OAuth endpoints retain their existing mapping', async () => {
  for (const path of ['/auth/me', '/auth/login/otp/request', '/auth/refresh', '/auth/mcp/authorize', '/auth/mcp/token', '/auth/mcp/revoke']) {
    let forwarded
    const echo = { async fetch(req) { forwarded = req; return new Response(null, { status: 204 }) } }
    assert.equal(restrictedPublicAuthPath(path), false)
    assert.equal((await dispatchLegacyPublicAuth(request(path), echo, forward)).status, 204, path)
    assert.equal(new URL(forwarded.url).pathname, path)
    assert.equal((await dispatchVersionedApiRequest(request('/v1' + path), { AUTH: echo })).status, 204, path)
    assert.equal(new URL(forwarded.url).pathname, path)
  }
})

test('external callers cannot transfer reserved service proof but request data remains intact', async () => {
  for (const path of ['/auth/login', '/v1/auth/login', '/v1/opoint/products', '/v1/omy/devices/register']) {
    let forwarded
    const echo = { async fetch(req) { forwarded = req; return new Response(null, { status: 204 }) } }
    const original = new Request('https://api.otya.site' + path + '?source=fixture', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer fixture', 'Content-Type': 'application/json',
        'X-Otya-Service': 'fixture', 'X-Otya-Service-Token': 'fixture',
        'X-Otya-Session-Refresh': 'fixture', 'X-Otya-Internal-Secret': 'fixture',
        'X-Internal-Secret': 'fixture', 'X-Otya-Admin-Action': 'fixture',
        'Idempotency-Key': 'fixture-key',
      },
      body: '{"fixture":true}',
    })
    const response = path.startsWith('/v1/')
      ? await dispatchVersionedApiRequest(original, { AUTH: echo, OPOINT_API: echo, OMY_API: echo })
      : await dispatchLegacyPublicAuth(original, echo, forward)
    assert.equal(response.status, 204)
    for (const name of ['x-otya-service','x-otya-service-token','x-otya-session-refresh','x-otya-internal-secret','x-internal-secret','x-otya-admin-action']) {
      assert.equal(forwarded.headers.get(name), null, name)
    }
    assert.equal(forwarded.headers.get('authorization'), 'Bearer fixture')
    assert.equal(forwarded.headers.get('idempotency-key'), 'fixture-key')
    assert.equal(new URL(forwarded.url).search, '?source=fixture')
    assert.deepEqual(await forwarded.json(), { fixture: true })
  }
})

test('all supported media route groups share the same destination contract', () => {
  for (const group of ['/v1/omy', '/v1/omy-play']) {
    for (const path of ['/health', '/apk/arm64', '/apk/arm32']) {
      const route = resolveVersionedApiRoute(group + path)
      assert.equal(route.upstreamPrefix, path)
      assert.equal(route.exact, true)
      assert.equal(Boolean(route.legacy), group.endsWith('omy-play'))
    }
    const common = resolveVersionedApiRoute(group + '/releases/latest')
    assert.equal(common.upstreamPrefix, '/v1')
    assert.equal(common.prefix, group)
  }
  assert.equal(resolveVersionedApiRoute('/omy-play/api/device').upstreamPrefix, '/omy-play')
})

test('production legacy forwarding cannot skip the shared route policy', () => {
  const entry = readFileSync(new URL('../src/entrypoint.mjs', import.meta.url), 'utf8')
  const gateway = readFileSync(new URL('../src/lib/api-gateway.mjs', import.meta.url), 'utf8')
  assert.match(entry, /dispatchLegacyPublicAuth\(request,runtimeEnv\.AUTH,serviceFetch\)/)
  assert.doesNotMatch(entry, /serviceFetch\(runtimeEnv\.AUTH,request,/)
  assert.match(gateway, /restrictedPublicAuthPath\(pathname\.slice/)
  assert.match(gateway, /externalServiceHeaders\(request\.headers\)/)
})
