import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CUSTOMER_SERVICES, CUSTOMER_OVERVIEW_PATH, customerOverview } from '../src/lib/customer-overview.mjs'
const url = 'https://api.otya.site' + CUSTOMER_OVERVIEW_PATH
test('native customer and website share only public in-person services', async () => {
  const r = customerOverview(new Request(url, {headers: {authorization: 'Bearer synthetic', cookie: 'private=synthetic'}}))
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('set-cookie'), null)
  assert.equal(r.headers.get('cache-control'), 'no-store')
  const data = await r.json()
  assert.deepEqual(Object.keys(data).sort(), ['onlineTransactions','schemaVersion','services','shop'])
  assert.deepEqual(data.services, CUSTOMER_SERVICES)
  assert.equal(data.onlineTransactions, false)
  assert.equal(data.shop.mode, 'in_person')
  assert.ok(data.services.every(s => Object.keys(s).sort().join(',') === 'description,detail,id,title'))
  assert.equal(new Set(data.services.map(s => s.id)).size, 3)
  const page = readFileSync(new URL('../src/app/shop/page.tsx', import.meta.url), 'utf8')
  assert.match(page, /CUSTOMER_SERVICES as services/)
})
test('customer endpoint is read-only and not a proxy to staff services', async () => {
  for (const method of ['POST','PUT','PATCH','DELETE']) assert.equal(customerOverview(new Request(url, {method})).status, 405)
  assert.equal(customerOverview(new Request(url + '?companyId=secret')).status, 400)
  const head = customerOverview(new Request(url, {method:'HEAD'}))
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
  const router = readFileSync(new URL('../src/production-router.mjs', import.meta.url), 'utf8')
  assert.match(router, /host === API_HOST && url\.pathname === CUSTOMER_OVERVIEW_PATH\) return customerOverview\(request\)/)
  assert.ok(router.indexOf('if (isRetiredMediaPath(url.pathname))') < router.indexOf('url.pathname === CUSTOMER_OVERVIEW_PATH'))
})
test('only approved origins can read the public API from a browser, no credential CORS', async () => {
  const allowed = customerOverview(new Request(url, {headers: {origin:'https://otya.site'}}))
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://otya.site')
  assert.equal(allowed.headers.get('access-control-allow-credentials'), null)
  assert.equal(customerOverview(new Request(url, {headers: {origin:'https://untrusted.invalid'}})).status, 403)
  const preflight = (method, headers) => customerOverview(new Request(url, {method:'OPTIONS', headers:{origin:'https://otya.site','access-control-request-method': method,'access-control-request-headers':headers}}))
  assert.equal(preflight('GET','accept').status, 204)
  assert.equal(preflight('POST','accept').status, 403)
  assert.equal(preflight('GET','authorization').status, 403)
})
