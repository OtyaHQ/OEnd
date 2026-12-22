import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dispatchVersionedApiRequest, resolveVersionedApiRoute } from '../src/lib/api-gateway.mjs'

const productionRouter = readFileSync(new URL('../src/production-router.mjs', import.meta.url), 'utf8')

test('the public API has one canonical route group per service and bounded legacy aliases', () => {
  assert.equal(resolveVersionedApiRoute('/v1/webhooks/egosms')?.binding, 'AUTH')
  assert.equal(resolveVersionedApiRoute('/v1/webhooks/egosms/extra'), null)
  assert.equal(resolveVersionedApiRoute('/v1/auth/me')?.binding, 'AUTH')
  assert.equal(resolveVersionedApiRoute('/v1/auth/phone/request'), null)
  assert.equal(resolveVersionedApiRoute('/v1/auth/phone/verify'), null)
  for (const path of [
    '/v1/auth/mcp/verify',
    '/v1/auth/mcp/consent/context',
    '/v1/auth/mcp/consent/respond',
    '/v1/auth/.well-known/oauth-authorization-server',
  ]) assert.equal(resolveVersionedApiRoute(path), null)
  assert.equal(resolveVersionedApiRoute('/v1/opoint/products')?.binding, 'OPOINT_API')
  assert.equal(resolveVersionedApiRoute('/v1/omy/health')?.binding, 'OMY_API')
  assert.equal(resolveVersionedApiRoute('/v1/omy-play/health')?.binding, 'OMY_API')
  assert.equal(resolveVersionedApiRoute('/omy-play/health')?.binding, 'OMY_API')
  assert.equal(resolveVersionedApiRoute('/omy-player/health'), null)
  assert.equal(resolveVersionedApiRoute('/v1/authentication/me'), null)
  assert.equal(resolveVersionedApiRoute('/v1/opointing/products'), null)
})

test('EgoSMS delivery webhook is routed to OID and preserves the protected query token', async () => {
  let forwarded
  const response = await dispatchVersionedApiRequest(
    new Request('https://api.otya.site/v1/webhooks/egosms?token=' + 'a'.repeat(64), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        MsgFollowUpUniqueCode: 'track-12345678',
        number: '256700111222',
        Status: 'Success',
        deliveryDate: new Date().toISOString(),
      }),
    }),
    { AUTH: { async fetch(request) { forwarded = request; return new Response(null, { status: 200 }) } } },
  )
  assert.equal(response.status, 200)
  assert.equal(new URL(forwarded.url).origin, 'https://oid.internal')
  assert.equal(new URL(forwarded.url).pathname, '/internal/webhooks/egosms')
  assert.equal(new URL(forwarded.url).searchParams.get('token'), 'a'.repeat(64))
  assert.equal(await forwarded.json().then(body => body.Status), 'Success')
})

test('Opoint gateway forwards bearer auth, strips browser cookies and maps the stable path', async () => {
  let forwarded
  const request = new Request('https://api.otya.site/v1/opoint/products?limit=10', {
    method: 'GET',
    headers: { Authorization: 'Bearer test-access-token', Cookie: '__Host-otya_access=never-forward', Origin: 'https://otya.site' },
  })
  const response = await dispatchVersionedApiRequest(request, {
    OPOINT_API: { async fetch(upstream) { forwarded = upstream; return new Response('unauthorized', { status: 401 }) } },
  })
  assert.equal(response.status, 401)
  assert.equal(new URL(forwarded.url).origin, 'https://opoint.internal')
  assert.equal(new URL(forwarded.url).pathname, '/v1/products')
  assert.equal(new URL(forwarded.url).search, '?limit=10')
  assert.equal(forwarded.headers.get('authorization'), 'Bearer test-access-token')
  assert.equal(forwarded.headers.get('cookie'), null)
  assert.equal(forwarded.headers.get('x-otya-gateway-version'), '1')
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://otya.site')
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
})

test('OEnd production router accepts legacy Omy paths through the shared API gateway', () => {
  assert.match(productionRouter, /host === API_HOST && \([\s\S]*url\.pathname === '\/omy-play'[\s\S]*url\.pathname\.startsWith\('\/omy-play\/'\)[\s\S]*dispatchVersionedApiRequest\(request, env\)/)
})

test('canonical Omy APK download paths map to the product worker root handler', async () => {
  for (const abi of ['arm64', 'arm32']) {
    let forwarded
    const response = await dispatchVersionedApiRequest(
      new Request(`https://api.otya.site/v1/omy/apk/${abi}?tag=v1.0.0%2B1`),
      { OMY_API: { async fetch(request) { forwarded = request; return new Response('apk') } } },
    )
    assert.equal(response.status, 200)
    assert.equal(new URL(forwarded.url).pathname, `/apk/${abi}`)
    assert.equal(new URL(forwarded.url).search, '?tag=v1.0.0%2B1')
  }
})

test('canonical and compatibility Omy release metadata paths map to the current backend handler', async () => {
  for (const path of ['/v1/omy/releases/latest', '/v1/omy-play/releases/latest']) {
    let forwarded
    const response = await dispatchVersionedApiRequest(
      new Request('https://api.otya.site' + path),
      { OMY_API: { async fetch(request) { forwarded = request; return new Response(JSON.stringify({ data: { available: false } }), { status: 200 }) } } },
    )
    assert.equal(response.status, 200)
    assert.equal(new URL(forwarded.url).pathname, '/v1/releases/latest')
    assert.deepEqual(await response.json(), { data: { available: false } })
  }
})

test('legacy versioned Omy APK aliases preserve download compatibility', async () => {
  let forwarded
  const response = await dispatchVersionedApiRequest(
    new Request('https://api.otya.site/v1/omy-play/apk/arm64?tag=v1.0.0%2B1'),
    { OMY_API: { async fetch(request) { forwarded = request; return new Response('apk') } } },
  )
  assert.equal(response.status, 200)
  assert.equal(new URL(forwarded.url).pathname, '/apk/arm64')
})

test('Omy health probes map to the product workers non-versioned health handler', async () => {
  for (const path of ['/v1/omy/health', '/v1/omy-play/health']) {
    let forwarded
    const response = await dispatchVersionedApiRequest(
      new Request('https://api.otya.site' + path),
      { OMY_API: { async fetch(request) { forwarded = request; return new Response('ready') } } },
    )
    assert.equal(response.status, 200)
    assert.equal(new URL(forwarded.url).pathname, '/health')
  }
})

test('Omy Play paths use the same gateway and preserve JSON bodies', async () => {
  let forwarded
  const request = new Request('https://api.otya.site/v1/omy/devices/register', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: 'test' }),
  })
  const response = await dispatchVersionedApiRequest(request, {
    OMY_API: { async fetch(upstream) { forwarded = upstream; return new Response('ok', { status: 201 }) } },
  })
  assert.equal(response.status, 201)
  assert.equal(new URL(forwarded.url).pathname, '/v1/devices/register')
  assert.deepEqual(await forwarded.json(), { device: 'test' })
  assert.equal(response.headers.get('x-otya-api-version'), '1')
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
})

test('versioned Omy Play alias remains compatible with supported clients', async () => {
  let forwarded
  const response = await dispatchVersionedApiRequest(
    new Request('https://api.otya.site/v1/omy-play/notifications?limit=5'),
    { OMY_API: { async fetch(request) { forwarded = request; return new Response('ok') } } },
  )
  assert.equal(response.status, 200)
  assert.equal(new URL(forwarded.url).pathname, '/v1/notifications')
  assert.equal(new URL(forwarded.url).search, '?limit=5')
})

test('legacy Omy mobile paths are forwarded through OEnd to the private OMY binding', async () => {
  let forwarded
  const request = new Request('https://api.otya.site/omy-play/api/device?source=installed-app', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer test-token' },
    body: JSON.stringify({ deviceId: 'device-12345678' }),
  })
  const response = await dispatchVersionedApiRequest(request, {
    OMY_API: { async fetch(upstream) { forwarded = upstream; return new Response('accepted', { status: 202 }) } },
  })
  assert.equal(response.status, 202)
  assert.equal(new URL(forwarded.url).origin, 'https://omy.internal')
  assert.equal(new URL(forwarded.url).pathname, '/omy-play/api/device')
  assert.equal(new URL(forwarded.url).search, '?source=installed-app')
  assert.equal(forwarded.headers.get('authorization'), 'Bearer test-token')
  assert.deepEqual(await forwarded.json(), { deviceId: 'device-12345678' })
  assert.equal(response.headers.get('x-otya-api-version'), '1')
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
})

test('OID public API is one /v1/auth route group', async () => {
  let forwarded
  const response = await dispatchVersionedApiRequest(
    new Request('https://api.otya.site/v1/auth/me'),
    { AUTH: { async fetch(request) { forwarded = request; return new Response('unauthorized', { status: 401 }) } } },
  )
  assert.equal(response.status, 401)
  assert.equal(new URL(forwarded.url).pathname, '/auth/me')
})

test('CORS preflight permits only approved Otya origins and headers', async () => {
  let called = false
  const env = { OPOINT_API: { async fetch() { called = true; return new Response('unexpected') } } }
  const good = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/opoint/products', {
    method: 'OPTIONS', headers: { Origin: 'https://space.otya.site', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization,content-type' },
  }), env)
  assert.equal(good.status, 204)
  assert.equal(good.headers.get('access-control-allow-origin'), 'https://space.otya.site')
  assert.equal(good.headers.get('access-control-allow-credentials'), null)
  assert.equal(called, false)
  const denied = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/opoint/products', {
    method: 'OPTIONS', headers: { Origin: 'https://untrusted.example', 'Access-Control-Request-Method': 'GET' },
  }), env)
  assert.equal(denied.status, 403)
  const badHeader = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/opoint/products', {
    method: 'OPTIONS', headers: { Origin: 'https://otya.site', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'x-unapproved-header' },
  }), env)
  assert.equal(badHeader.status, 403)
})

test('Omy public consumer origin can use the OID bearer API without cookie credentials', async () => {
  let forwarded
  const response = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/auth/register', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://omy.otya.site',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  }), {
    AUTH: { async fetch(request) { forwarded = request; return new Response('unexpected') } },
  })
  assert.equal(response.status, 204)
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://omy.otya.site')
  assert.equal(response.headers.get('access-control-allow-credentials'), null)
  assert.equal(forwarded, undefined)
})

test('upstream binding failures return a stable 503 with approved CORS headers', async () => {
  const response = await dispatchVersionedApiRequest(
    new Request('https://api.otya.site/v1/omy/health', {
      headers: { Origin: 'https://omy.otya.site' },
    }),
    { OMY_API: { async fetch() { throw new Error('private service unavailable') } } },
  )
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: 'upstream_unavailable' })
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://omy.otya.site')
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
})

test('unknown versioned API paths fail closed and absent private bindings return 503', async () => {
  const unknown = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/system/private'))
  assert.equal(unknown.status, 404)
  const missing = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/opoint/products'), {})
  assert.equal(missing.status, 503)
})
test('shared OID phone verification paths are not routed to consumer clients', async () => {
  let called = false
  for (const path of ['/v1/auth/phone/request', '/v1/auth/phone/verify']) {
    const response = await dispatchVersionedApiRequest(
      new Request('https://api.otya.site' + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone_number: '+256700123456', otp: 'A1234' }),
      }),
      { AUTH: { async fetch() { called = true; return new Response('unexpected') } } },
    )
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), { error: 'api_route_not_found' })
  }
  assert.equal(called, false)
})



test('private OID MCP verification, consent and metadata routes fail closed through the public gateway', async () => {
  let called = false
  for (const path of [
    '/v1/auth/mcp/verify',
    '/v1/auth/mcp/consent/context',
    '/v1/auth/mcp/consent/respond',
    '/v1/auth/.well-known/oauth-authorization-server',
  ]) {
    const isGet = path.endsWith('/context') || path.endsWith('oauth-authorization-server')
    const result = await dispatchVersionedApiRequest(
      new Request('https://api.otya.site' + path, {
        method: isGet ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: isGet ? undefined : '{}',
      }),
      { AUTH: { async fetch() { called = true; return new Response('unexpected') } } },
    )
    assert.equal(result.status, 404)
    assert.deepEqual(await result.json(), { error: 'api_route_not_found' })
  }
  assert.equal(called, false)
})


test('public gateway blocks OID MCP app and grant management endpoints', () => {
  for (const path of [
    '/v1/auth/mcp/clients',
    '/v1/auth/mcp/clients/otya_dev_example12345678',
    '/v1/auth/mcp/grants',
    '/v1/auth/mcp/grants/grant-id',
    '/v1/auth/mcp/grants/revoke-all',
  ]) assert.equal(resolveVersionedApiRoute(path), null)
})


test('gateway owns response CORS and strips service cookies without replacing existing Vary', async () => {
  const env = { OMY_API: { async fetch() { return new Response('ok', { headers: {
    'access-control-allow-origin': '*', 'access-control-allow-credentials': 'true',
    'access-control-allow-headers': '*', 'access-control-max-age': '3600',
    'set-cookie': 'upstream_session=example; Secure; HttpOnly',
    'vary': 'Accept-Encoding, origin',
  } }) } } }
  for (const origin of ['https://omy.otya.site', '']) {
    const response = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/omy/health', {
      headers: origin ? { Origin: origin } : {},
    }), env)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('access-control-allow-origin'), origin || null)
    assert.equal(response.headers.get('access-control-allow-credentials'), null)
    assert.equal(response.headers.get('access-control-allow-headers'), null)
    assert.equal(response.headers.get('access-control-max-age'), null)
    assert.equal(response.headers.get('set-cookie'), null)
    assert.equal(response.headers.get('vary'), 'Accept-Encoding, origin')
  }
})

test('gateway adds Origin to Vary and preserves Vary wildcard', async () => {
  for (const [upstreamVary, expected] of [['Accept-Encoding', 'Accept-Encoding, Origin'], ['*', '*']]) {
    const response = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/omy/health', {
      headers: { Origin: 'https://otya.site' },
    }), { OMY_API: { async fetch() { return new Response('ok', { headers: { Vary: upstreamVary } }) } } })
    assert.equal(response.headers.get('vary'), expected)
  }
})

test('Atlas browser writes can preflight the scoped request headers and read retry guidance', async () => {
  const origin = 'https://space.otya.site'
  const url = 'https://api.otya.site/v1/opoint/products'
  const preflight = await dispatchVersionedApiRequest(new Request(url, {
    method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,content-type,idempotency-key,x-company-id' },
  }), {})
  assert.equal(preflight.status, 204)
  assert.match(preflight.headers.get('access-control-allow-headers'), /idempotency-key/)
  assert.match(preflight.headers.get('access-control-allow-headers'), /x-company-id/)
  const response = await dispatchVersionedApiRequest(new Request(url, {
    method: 'POST', headers: { Origin: origin, Authorization: 'Bearer test', 'Idempotency-Key': 'operation-123',
      'x-company-id': 'company-123', Cookie: 'never=forward', 'Content-Type': 'application/json' }, body: '{}',
  }), { OPOINT_API: { async fetch(request) {
    assert.equal(request.headers.get('idempotency-key'), 'operation-123')
    assert.equal(request.headers.get('x-company-id'), 'company-123')
    assert.equal(request.headers.get('cookie'), null)
    assert.equal(await request.text(), '{}')
    return new Response('retry', { status: 429, headers: { 'Retry-After': '60' } })
  } } })
  assert.equal(response.status, 429)
  assert.equal(response.headers.get('retry-after'), '60')
  assert.match(response.headers.get('access-control-expose-headers'), /retry-after/)
  assert.equal(response.headers.get('access-control-allow-origin'), origin)
  const unrelated = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/auth/login', {
    method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'x-company-id' },
  }), {})
  assert.equal(unrelated.status, 403)
})

test('gateway failures are readable only by approved browser origins', async () => {
  for (const [path, method, status] of [
    ['/v1/opoint/products', 'GET', 503],
    ['/v1/system/private', 'GET', 404],
    ['/v1/opoint/products', 'PUT', 503],
    ['/v1/opoint/products', 'PROPFIND', 405],
  ]) {
    const response = await dispatchVersionedApiRequest(new Request('https://api.otya.site' + path, {
      method, headers: { Origin: 'https://space.otya.site' },
    }), {})
    assert.equal(response.status, status)
    assert.equal(response.headers.get('access-control-allow-origin'), 'https://space.otya.site')
    assert.match(response.headers.get('vary'), /Origin/i)
  }
  const denied = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/opoint/products', {
    headers: { Origin: 'https://untrusted.example' },
  }), {})
  assert.equal(denied.status, 403)
  assert.equal(denied.headers.get('access-control-allow-origin'), null)
})
