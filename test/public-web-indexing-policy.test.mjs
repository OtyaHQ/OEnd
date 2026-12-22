import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PRIVATE_WEB_PATHS, isPrivateWebPath, applyPrivateWebPolicy, privateSpaceRobotsResponse } from '../src/lib/private-web-policy.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const space = 'space.otya.site'

test('private paths and nested paths are nonindexable without prefix overmatching', () => {
  for (const path of PRIVATE_WEB_PATHS) {
    assert.equal(isPrivateWebPath(path), true, path)
    assert.equal(isPrivateWebPath(path + '/'), true, path)
    assert.equal(isPrivateWebPath(path + '/example'), true, path)
    assert.equal(isPrivateWebPath(path + '-public'), false, path)
  }
  for (const path of ['/', '/company/', '/shop/', '/music/', '/delete-account/', '/docs/', '/status/']) {
    assert.equal(isPrivateWebPath(path), false, path)
  }
})

test('Space pages, redirects and RSC responses receive noindex and no-store directives', () => {
  for (const path of ['/', '/u/EXAMPLE/overview/', '/sign-in/', '/account/?_rsc=abc', '/developer-connections/', '/api/account-session/user', '/robots.txt']) {
    const headers = new Headers({ 'Cache-Control': 'public, max-age=3600', 'Vary': 'Accept-Encoding' })
    applyPrivateWebPolicy(headers, new URL('https://' + space + path), space)
    assert.equal(headers.get('X-Robots-Tag'), 'noindex, nofollow', path)
    assert.equal(headers.get('Cache-Control'), 'private, no-store, max-age=0', path)
    assert.equal(headers.get('Vary'), 'Accept-Encoding', path)
  }
  for (const path of PRIVATE_WEB_PATHS) {
    const headers = new Headers()
    applyPrivateWebPolicy(headers, new URL('https://otya.site' + path + '/'), space)
    assert.equal(headers.get('X-Robots-Tag'), 'noindex, nofollow', path)
    assert.equal(headers.get('Cache-Control'), 'private, no-store, max-age=0', path)
  }
})

test('public pages and immutable Space framework assets retain upstream cache policy', () => {
  const publicHeaders = new Headers({ 'Cache-Control': 'public, max-age=600' })
  applyPrivateWebPolicy(publicHeaders, new URL('https://otya.site/shop/'), space)
  assert.equal(publicHeaders.get('Cache-Control'), 'public, max-age=600')
  assert.equal(publicHeaders.get('X-Robots-Tag'), null)
  const assetHeaders = new Headers({ 'Cache-Control': 'public, max-age=31536000, immutable' })
  applyPrivateWebPolicy(assetHeaders, new URL('https://' + space + '/_next/static/chunks/example.js'), space)
  assert.equal(assetHeaders.get('Cache-Control'), 'public, max-age=31536000, immutable')
  assert.equal(assetHeaders.get('X-Robots-Tag'), 'noindex, nofollow')
})

test('Space robots is host-specific, plain text, and handles HEAD', async () => {
  const get = privateSpaceRobotsResponse('GET')
  assert.equal(get.headers.get('Content-Type'), 'text/plain; charset=utf-8')
  assert.equal(await get.text(), 'User-agent: *\nDisallow: /\n')
  assert.equal(privateSpaceRobotsResponse('HEAD').body, null)
  const router = read('src/production-router.mjs')
  assert.match(router, /if \(host === SPACE_HOST\) \{\s*if \(url\.pathname === '\/robots\.txt'/)
  assert.match(router, /applyPrivateWebPolicy\(headers, url, SPACE_HOST\)/)
  assert.equal((router.match(/return withRequestSecurityHeaders\(response, requestId, url\)/g) || []).length, 2)
})

test('sitemap lists only indexable canonical public pages, including support and deletion', () => {
  const sitemap = read('src/app/sitemap.ts')
  const paths = [...sitemap.matchAll(/url: `\$\{BASE\}([^\x60]+)`/g)].map(match => match[1])
  assert.equal(paths.length, 14)
  assert.equal(new Set(paths).size, paths.length)
  for (const route of ['/omy-play/', '/music/', '/download/omy-play/']) assert.ok(!paths.includes(route), route)
  for (const route of ['/docs/', '/status/', '/delete-account/', '/company/', '/press/']) assert.ok(paths.includes(route), route)
  for (const path of paths) {
    assert.ok(path.endsWith('/'), path)
    assert.equal(isPrivateWebPath(path), false, path)
    const source = read('src/app/' + (path === '/' ? '' : path.slice(1)) + 'page.tsx')
    assert.ok(source.includes("canonical: 'https://otya.site" + path + "'") ||
      source.includes('canonical: `\${SITE_URL}' + path + '`'), path)
    assert.doesNotMatch(source, /import\s*\{\s*(?:permanentRedirect|redirect)\s*\}\s*from\s*['"]next\/navigation['"]/)
  }
  assert.doesNotMatch(sitemap, /\$\{BASE\}\/(contact|opoint|services|documents|my-account)\//)
  assert.match(read('src/app/robots.ts'), /\.\.\.PRIVATE_WEB_PATHS/)
})
