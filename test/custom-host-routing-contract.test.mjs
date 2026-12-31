import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isRetiredMediaPath, retiredMediaResponse } from '../src/lib/retired-media.mjs'
const router = readFileSync(new URL('../src/production-router.mjs', import.meta.url), 'utf8')
const wrangler = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
const nextConfig = readFileSync(new URL('../next.config.mjs', import.meta.url), 'utf8')
const status = readFileSync(new URL('../src/app/status/page.tsx', import.meta.url), 'utf8')
const statusClient = readFileSync(new URL('../src/app/status/StatusClient.tsx', import.meta.url), 'utf8')
test('www, Docs and Status links converge on one canonical website origin', () => {
  assert.ok(router.includes("host === 'www.otya.site'"))
  assert.ok(router.includes("host === DOCS_HOST"))
  assert.ok(router.includes("host === STATUS_HOST"))
  assert.ok(router.includes("redirectToHost(url, APP_HOST, url.pathname, 308)"))
  assert.ok(router.includes("url.pathname === '/' || url.pathname === '/docs'"))
  assert.ok(router.includes("url.pathname === '/' || url.pathname === '/status'"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/docs/')"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/status/')"))
})
test('only canonical Otya public hostnames are bound to OEnd', () => {
  for (const hostname of ['otya.site','www.otya.site','docs.otya.site','status.otya.site','space.otya.site','api.otya.site']) assert.ok(wrangler.includes('pattern = "' + hostname + '"'))
  assert.doesNotMatch(router, /petersmartlink\.com|LEGACY_HOST_REDIRECTS/)
  assert.doesNotMatch(wrangler, /petersmartlink\.com/)
})
test('Space root and signed-in account routes remain in the Space surface', () => {
  assert.ok(router.includes("url.pathname === '/' || url.pathname === '/space'"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/space/')"))
  assert.ok(router.includes("url.pathname === '/account'"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/account/')"))
  assert.ok(router.includes("pathname.startsWith('/account/')"))
  assert.ok(router.includes("pathname === '/admin'"))
  assert.ok(router.includes("pathname.startsWith('/admin/')"))
})
test('retired media download paths stop with a neutral 410 and no redirect', async () => {
  assert.ok(router.includes('if (isRetiredMediaPath(url.pathname)) return retiredMediaResponse(request)'))
  for (const path of ['/download/otya-player', '/download/omy-play']) {
    assert.equal(isRetiredMediaPath(path), true)
    const response = retiredMediaResponse(new Request('https://otya.site' + path))
    assert.equal(response.status, 410)
    assert.equal(response.headers.get('location'), null)
    assert.match(await response.text(), /Otya Client/)
  }
})
test('the old O owner URL redirects into the private O console in Space', () => {
  assert.ok(router.includes("url.pathname === '/ask' || url.pathname === '/ask/'"))
  assert.ok(router.includes("redirectToHost(url, SPACE_HOST, '/admin/ai/')"))
})
test('Docs and Status are served on apex paths while legacy subdomains redirect', () => {
  assert.ok(router.includes("host === DOCS_HOST"))
  assert.ok(router.includes("host === STATUS_HOST"))
  assert.ok(router.includes("redirectToHost(url, APP_HOST, canonicalPath, 308)"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/docs/')"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/help/')"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/status/')"))
  assert.ok(!router.includes("redirectToHost(url, DOCS_HOST"))
  assert.ok(!router.includes("redirectToHost(url, STATUS_HOST"))
})
test('surface rewrites preserve browser hostname and Next trailing slash policy', () => {
  assert.ok(nextConfig.includes('trailingSlash: true'))
  assert.ok(router.includes('async function dispatchSurface'))
  assert.ok(router.includes("headers.set('X-Forwarded-Host', url.hostname)"))
  assert.ok(router.includes('target.pathname = pathname'))
  assert.ok(!router.includes('target.hostname = APP_HOST'))
  for (const path of ['/space/','/account/','/sign-in/','/docs/']) assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '" + path + "')"))
})
test('legacy public hostnames converge on apex paths while account sessions stay isolated', () => {
  for (const path of ['/docs','/help','/status','/account','/admin']) assert.ok(router.includes("url.pathname === '" + path + "'"))
  assert.ok(router.includes("redirectToHost(url, APP_HOST, canonicalPath, 308)"))
  assert.ok(router.includes("redirectToHost(url, SPACE_HOST, '/account/')"))
  assert.ok(router.includes("redirectToHost(url, SPACE_HOST, url.pathname)"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/docs/')"))
  assert.ok(router.includes("dispatchSurface(request, url, env, ctx, '/status/')"))
})
test('custom surfaces keep HTTPS and generated OpenNext routing explicit', () => {
  assert.ok(router.includes("target.protocol = 'https:'"))
  assert.ok(router.includes("import openNextWorker from '../.open-next/worker.js'"))
  assert.ok(router.includes('Response.redirect(target.toString(), status)'))
})
test('public Status exposes safe service meaning, not internal monitoring details', () => {
  assert.ok(status.includes("title: 'Otya Status'"))
  assert.ok(status.includes('LiveStatusPanel'))
  assert.ok(statusClient.includes("fetch('/api/status'"))
  for (const source of [status,statusClient]) {
    assert.ok(!source.includes('CLOUDFLARE_ACCOUNT_ID'))
    assert.ok(!source.includes('INTERNAL_SECRET'))
    assert.ok(!source.includes('D1 database'))
    assert.ok(!source.includes('R2 bucket'))
  }
})
