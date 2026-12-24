import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { isPublicLegacyMediaPage, isRetiredMediaPath, retiredMediaResponse } from '../src/lib/retired-media.mjs'
const read = file => readFileSync(new URL('../'+file, import.meta.url), 'utf8')
test('retired media paths return 410 without datastore, cache, redirects or account access', async () => {
  for (const path of ['/omy-play','/v1/omy/health','/v1/omy-play/releases/latest','/api/omy-play/latest','/download/omy-play/','/download/otya-player','/download','/check-update','/api/app-config','/otya-player','/apps/otya-player','/api/push','/api/bookmarks','/api/equalizer','/music','/api/music/search','/apk/arm64','/latest','/api/version','/api/together/create','/api/admin/release-workflow/status']) {
    assert.equal(isRetiredMediaPath(path),true,path)
    const response=retiredMediaResponse(new Request('https://api.otya.site'+path))
    assert.equal(response.status,410)
    assert.equal(response.headers.get('cache-control'),'no-store')
    assert.equal(response.headers.get('location'),null)
    assert.equal((await response.json()).error,'product_retired')
  }
  const head=retiredMediaResponse(new Request('https://otya.site/omy-play',{method:'HEAD'}))
  assert.equal(head.status,410);assert.equal(await head.text(),'')
})
test('shared identity, private Atlas and customer routes are not retired', () => {
  for (const path of ['/','/apps','/shop','/help','/privacy','/delete-account','/v1/auth','/v1/webhooks/egosms','/v1/opoint/products','/api/opoint/v1/products','/api/admin/ai/status','/omy-player-other']) assert.equal(isRetiredMediaPath(path),false,path)
  const router=read('src/production-router.mjs')
  assert.ok(router.indexOf('if (isRetiredMediaPath(url.pathname) && !isPublicLegacyMediaPage(request))') < router.indexOf('return dispatchVersionedApiRequest(request, env)'))
  assert.doesNotMatch(read('wrangler.toml'),/binding\s*=\s*"OMY_API"/)
  const deploy=read('.github/workflows/deploy.yml')
  const smoke=read('scripts/verify-production-smoke.sh')
  assert.doesNotMatch(deploy,/deploy-omy:|\[DEPLOY-OMY\]|repository: OtyaHQ\/Omy|omy_play=true/)
  assert.ok(smoke.includes('check "https://otya.site/download/omy-play/" "^200$"'))
  assert.ok(smoke.includes('check "https://otya.site/api/omy-play/latest" "^410$"'))
})
test('active pages use a wordmark and do not promote retired media', () => {
  assert.match(read('src/components/SiteFooter.tsx'), /\['Legacy app support', '\/omy-play'\]/)
  for(const path of ['src/components/SiteNav.tsx','src/app/apps/page.tsx','src/app/docs/page.tsx','src/app/status/page.tsx','src/app/press/page.tsx','src/app/official/page.tsx','src/app/not-found.tsx','src/components/AccountNotices.tsx']) assert.doesNotMatch(read(path),/href=["'][^"']*\/(?:omy-play|download\/omy-play)|https:\/\/otya\.site\/latest/)
  for(const path of ['src/components/SiteNav.tsx','src/components/SiteFooter.tsx']) assert.match(read(path),/<OtyaWordmark \/>/)
})

test('public recovery is restricted to exact website page reads, not service APIs or writes', () => {
  for (const host of ['otya.site','www.otya.site']) for (const method of ['GET','HEAD']) {
    for (const path of ['/omy-play','/omy-play/','/download/omy-play','/download/omy-play/','/download/otya-player']) {
      assert.equal(isPublicLegacyMediaPage(new Request('https://'+host+path,{method})),true,path)
    }
  }
  for (const host of ['api.otya.site','space.otya.site','other.example']) {
    assert.equal(isPublicLegacyMediaPage(new Request('https://'+host+'/omy-play')),false)
  }
  for (const method of ['POST','PUT','DELETE','PATCH','OPTIONS']) {
    assert.equal(isPublicLegacyMediaPage(new Request('https://otya.site/omy-play',{method})),false)
  }
  for (const path of ['/api/omy-play/latest','/api/omy-play/apk/arm64','/v1/omy-play/health','/omy-play/private','/download/omy-play/anything','/apk/arm64','/latest','/api/together/create']) {
    assert.equal(isPublicLegacyMediaPage(new Request('https://otya.site'+path)),false,path)
  }
})
test('legacy recovery copy does not claim unavailable APKs are retained or retry retired endpoints', () => {
  assert.doesNotMatch(read('src/app/omy-play/page.tsx'), /existing downloads and account support remain available/)
  assert.doesNotMatch(read('src/app/download/omy-play/page.tsx'), /Existing downloads are retained/)
  assert.equal(existsSync(new URL('../src/app/download/omy-play/DownloadButtons.tsx', import.meta.url)), false)
})
