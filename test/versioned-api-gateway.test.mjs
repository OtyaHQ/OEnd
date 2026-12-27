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
  assert.equal(resolveVersionedApiRoute('/v1/atlas/products')?.binding, 'OPOINT_API')
  assert.equal(resolveVersionedApiRoute('/v1/opoint/products')?.binding, 'OPOINT_API')
  assert.equal(resolveVersionedApiRoute('/v1/atlasing/products'), null)
  assert.equal(resolveVersionedApiRoute('/v1/omy/health'), null)
  assert.equal(resolveVersionedApiRoute('/v1/omy-play/health'), null)
  assert.equal(resolveVersionedApiRoute('/omy-play/health'), null)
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

test('retired media requests never reach a service even when a legacy binding exists', async () => {
  assert.match(productionRouter, /isRetiredMediaPath\(url\.pathname\) && !isPublicLegacyMediaPage\(request\)/)
  let calls = 0
  const binding = { async fetch() { calls++; return new Response('unexpected') } }
  for (const path of ['/v1/omy/health', '/v1/omy-play/releases/latest', '/omy-play/api/device', '/v1/omy/apk/arm64', '/api/omy-play/latest', '/api/bookmarks', '/api/equalizer']) {
    for (const method of ['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS']) {
      const request = new Request('https://api.otya.site' + path + '?source=fixture', { method })
      const response = await dispatchVersionedApiRequest(request, { OMY_API: binding, AUTH: binding, OPOINT_API: binding })
      assert.equal(response.status, 410, path)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.equal(response.headers.get('x-otya-product-state'), 'retired')
      if (method === 'HEAD') assert.equal(await response.text(), '')
      else assert.equal((await response.json()).error, 'product_retired')
    }
  }
  assert.equal(calls, 0)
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
    new Request('https://api.otya.site/v1/opoint/products', {
      headers: { Origin: 'https://omy.otya.site' },
    }),
    { OPOINT_API: { async fetch() { throw new Error('private service unavailable') } } },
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
  const env = { OPOINT_API: { async fetch() { return new Response('ok', { headers: {
    'access-control-allow-origin': '*', 'access-control-allow-credentials': 'true',
    'access-control-allow-headers': '*', 'access-control-max-age': '3600',
    'set-cookie': 'upstream_session=example; Secure; HttpOnly',
    'vary': 'Accept-Encoding, origin',
  } }) } } }
  for (const origin of ['https://omy.otya.site', '']) {
    const response = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/opoint/products', {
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
    const response = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/opoint/products', {
      headers: { Origin: 'https://otya.site' },
    }), { OPOINT_API: { async fetch() { return new Response('ok', { headers: { Vary: upstreamVary } }) } } })
    assert.equal(response.headers.get('vary'), expected)
  }
})


test('Appwrite callback is exact, forwards signed bytes unchanged and rejects extra paths', async () => {
  assert.equal(resolveVersionedApiRoute('/v1/webhooks/appwrite')?.binding,'AUTH')
  assert.equal(resolveVersionedApiRoute('/v1/webhooks/appwrite/other'),null)
  assert.equal(resolveVersionedApiRoute('/v1/auth/appwrite/session')?.binding,'AUTH')
  let forwarded
  const raw='{"$id":"otya-synthetic","providerType":"push","status":"sent"}'
  const request=new Request('https://otya.site/v1/webhooks/appwrite',{
    method:'POST',body:raw,headers:{'x-appwrite-webhook-signature-256':'sha256='+'a'.repeat(64),
      'x-appwrite-webhook-delivery-id':'fixture','x-appwrite-webhook-timestamp':'1760000000',
      'x-otya-service-token':'spoofed'}
  })
  const result=await dispatchVersionedApiRequest(request,{AUTH:{async fetch(r){
    forwarded=r; return new Response(null,{status:204})
  }}})
  assert.equal(result.status,204)
  assert.equal(new URL(forwarded.url).pathname,'/internal/webhooks/appwrite')
  assert.equal(forwarded.headers.get('x-appwrite-webhook-delivery-id'),'fixture')
  assert.equal(forwarded.headers.get('x-appwrite-webhook-signature-256'),'sha256='+'a'.repeat(64))
  assert.equal(forwarded.headers.get('x-otya-service-token'),null)
  assert.equal(await forwarded.text(),raw)
})


test('canonical Atlas and compatibility Opoint routes use one private backend and strip spoofed service headers', async () => {
  const calls=[]
  const binding={fetch:async request=>{
    calls.push({url:request.url,auth:request.headers.get('authorization'),internal:request.headers.get('x-otya-service-token')})
    return new Response(null,{status:401})
  }}
  for(const name of ['atlas','opoint']){
    const r=await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/'+name+'/products?limit=4',{
      headers:{Authorization:'Bearer synthetic','X-Otya-Service-Token':'not-a-trusted-service-token'}
    }),{OPOINT_API:binding})
    assert.equal(r.status,401)
  }
  assert.deepEqual(calls[0],calls[1])
  assert.deepEqual(calls[0],{url:'https://opoint.internal/v1/products?limit=4',auth:'Bearer synthetic',internal:null})
})

test('private operational mail cannot be reached through versioned public routes', async()=>{
  const forbidden=['/internal/notifications/oend/operational-report','/v1/internal/notifications/oend/operational-report','/v1/auth/internal/notifications/oend/operational-report']
  let calls=0
  const env={AUTH:{async fetch(){calls++;return new Response(null,{status:202})}}}
  for(const path of forbidden){
    const response=await dispatchVersionedApiRequest(new Request('https://api.otya.site'+path,{method:'POST',body:'{}'}),env)
    // /v1/auth/internal maps to /auth/internal, not /internal; explicitly deny it.
    assert.equal(response.status,404,path)
  }
  assert.equal(calls,0)
})

test('Atlas canonical route and compatibility route use identical service authorization and request mapping', async () => {
  const forwarded = []
  const env = { OPOINT_API: { async fetch(request) {
    forwarded.push({url:request.url,method:request.method,token:request.headers.get('authorization'),cookie:request.headers.get('cookie'),injected:request.headers.get('x-otya-service-token'),body:await request.text()})
    return new Response('denied',{status:403,headers:{'set-cookie':'private=never','access-control-allow-origin':'*'}})
  } } }
  for (const prefix of ['atlas','opoint']) {
    const response = await dispatchVersionedApiRequest(new Request('https://api.otya.site/v1/'+prefix+'/sales?fixture=1',{
      method:'POST',headers:{authorization:'Bearer test-access-token',cookie:'test=never','x-otya-service-token':'spoofed','content-type':'application/json',origin:'https://otya.site'},body:'{}'
    }),env)
    assert.equal(response.status,403)
    assert.equal(response.headers.get('set-cookie'),null)
    assert.equal(response.headers.get('access-control-allow-origin'),'https://otya.site')
  }
  assert.deepEqual(forwarded[0],forwarded[1])
  assert.deepEqual(forwarded[0],{url:'https://opoint.internal/v1/sales?fixture=1',method:'POST',token:'Bearer test-access-token',cookie:null,injected:null,body:'{}'})
})
