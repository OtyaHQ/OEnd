import test from 'node:test'
import assert from 'node:assert/strict'
import { requestOpointSessionRefresh, readBoundedOpointBody } from '../src/lib/opoint-proxy-policy.mjs'

const binding = (status, body) => ({ async fetch(request) {
  assert.equal(request.method, 'POST')
  assert.equal(request.redirect, 'manual')
  assert.deepEqual(await request.json(), { refresh_token: 'saved-refresh' })
  return new Response(JSON.stringify(body), { status })
} })

test('only confirmed invalid or absent refresh credentials end an Atlas web session', async () => {
  assert.equal(await requestOpointSessionRefresh({}, ''), null)
  assert.equal(await requestOpointSessionRefresh(binding(401, {}), 'saved-refresh'), null)
  for (const status of [302, 400, 403, 404, 408, 429, 503]) {
    await assert.rejects(requestOpointSessionRefresh(binding(status, {}), 'saved-refresh'))
  }
  await assert.rejects(requestOpointSessionRefresh(binding(200, {}), 'saved-refresh'))
  await assert.rejects(requestOpointSessionRefresh({ async fetch() { throw new Error('offline') } }, 'saved-refresh'))
})

test('successful Atlas web refresh returns both rotated credentials', async () => {
  assert.deepEqual(await requestOpointSessionRefresh(binding(200, { access_token: 'new-access', refresh_token: 'new-refresh' }), 'saved-refresh'), {
    accessToken: 'new-access', refreshToken: 'new-refresh',
  })
})


test('bounded stream refuses oversized writes before buffering', async () => {
  let cancelled = false
  const body = new ReadableStream({pull(c){c.enqueue(new Uint8Array(1024))},cancel(){cancelled=true}}, {highWaterMark:0})
  const input = new Request('https://example.invalid', {method:'POST',body,duplex:'half'})
  assert.equal(await readBoundedOpointBody(input, 2048), null)
  assert.equal(cancelled, true)
  const valid = new Request('https://example.invalid',{method:'POST',body:'ok'})
  assert.equal(new TextDecoder().decode(await readBoundedOpointBody(valid,2)), 'ok')
})


import { registerHooks } from 'node:module'
const fakeNext = 'data:text/javascript,' + encodeURIComponent(`
export class NextResponse extends Response {
  constructor(body, options) {
    super(body, options)
    this.cookies = {set: (name, value, options) => {
      this.headers.append('set-cookie', name+'='+value+'; Max-Age='+options.maxAge)
    }}
  }
  static json(data, options) { return new NextResponse(JSON.stringify(data), options) }
}
export class NextRequest extends Request {}
`)
const fakeCloudflare = 'data:text/javascript,' + encodeURIComponent('export async function getCloudflareContext(){return {env:globalThis.__opointTestEnv}}')
const hook = registerHooks({resolve(specifier, context, next) {
  if (specifier === 'next/server') return {url:fakeNext, shortCircuit:true}
  if (specifier === '@opennextjs/cloudflare') return {url:fakeCloudflare, shortCircuit:true}
  if (specifier === '@/lib/opoint-proxy-policy.mjs') return {url:new URL('../src/lib/opoint-proxy-policy.mjs',import.meta.url).href,shortCircuit:true}
  return next(specifier,context)
}})
const route = await import('../src/app/api/opoint/[...path]/route.ts')
hook.deregister()
const context = {params:Promise.resolve({path:['session']})}
const req = (access, refresh) => {
  const request = new Request('https://otya.site/api/opoint/session')
  request.cookies = {get(name){const value = name === '__Host-otya_access' ? access : refresh; return value ? {value} : undefined}}
  return request
}
test('route preserves cookies on temporary identity failure', async () => {
  globalThis.__opointTestEnv = {AUTH:binding(503,{}),OPOINT_API:{fetch(){throw new Error('must not run')}}}
  const result = await route.GET(req('', 'saved-refresh'), context)
  assert.equal(result.status,503)
  assert.ok(!result.headers.get('set-cookie').includes('__Host-otya_refresh='))
})
test('route preserves rotated credentials when downstream fetch throws', async () => {
  let calls=0
  globalThis.__opointTestEnv = {AUTH:binding(200,{access_token:'new-access',refresh_token:'new-refresh'}),OPOINT_API:{fetch(){if(++calls===1)return new Response(null,{status:401});throw new Error('offline')}}}
  const result = await route.GET(req('old-access','saved-refresh'),context)
  assert.equal(result.status,503)
  assert.match(result.headers.get('set-cookie'),/__Host-otya_access=new-access/)
  assert.match(result.headers.get('set-cookie'),/__Host-otya_refresh=new-refresh/)
})
test('route clears cookies on confirmed invalid refresh', async () => {
  globalThis.__opointTestEnv = {AUTH:binding(401,{}),OPOINT_API:{fetch(){throw new Error('must not run')}}}
  const result = await route.GET(req('','saved-refresh'),context)
  assert.equal(result.status,401)
  assert.match(result.headers.get('set-cookie'),/__Host-otya_refresh=; Max-Age=0/)
})
