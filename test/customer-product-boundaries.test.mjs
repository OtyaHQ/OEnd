import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {isPublicClientDownloadPage,isRetiredMediaPath} from '../src/lib/retired-media.mjs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')

test('the public download information route is narrow and never reactivates retired release APIs',()=>{
  for(const host of ['otya.site','www.otya.site']) for(const method of ['GET','HEAD']) for(const path of ['/download','/download/'])
    assert.equal(isPublicClientDownloadPage(new Request('https://'+host+path,{method})),true)
  for(const url of ['https://api.otya.site/download','https://space.otya.site/download','https://otya.site/download?tag=v1','https://otya.site/download/omy-play','https://otya.site/apk/arm64','https://otya.site/latest'])
    assert.equal(isPublicClientDownloadPage(new Request(url)),false,url)
  assert.equal(isPublicClientDownloadPage(new Request('https://otya.site/download',{method:'POST'})),false)
  for(const path of ['/apk/arm64','/latest','/api/omy-play/latest']) assert.equal(isRetiredMediaPath(path),true)
  const router=read('src/production-router.mjs')
  assert.match(router,/isPublicClientDownloadPage\(request\)\) return redirectToHost\(url, APP_HOST, '\/apps\/', 302\)/)
  assert.ok(router.indexOf('if (isPublicClientDownloadPage(request))')<router.indexOf('if (isRetiredMediaPath(url.pathname)'))
  const page=read('src/app/apps/page.tsx')
  assert.match(page,/verified Otya Client download is not available yet/)
  assert.doesNotMatch(page,/\/apk\/|\/latest|\/admin\/|opoint\.otya\.site/)
})

test('Otya Client only declares identity and customer operations, separate from Atlas Web',()=>{
  const client=read('apps/otya-client/lib/customer_api.dart')
  const operations=[...client.matchAll(/\('(?:GET|POST|PATCH|DELETE)', '(\/v1\/[^']+)'\)/g)].map(m=>m[1])
  assert.deepEqual(operations,['/v1/auth/login/otp/request','/v1/auth/login/otp/verify','/v1/auth/me','/v1/auth/account/phone/request','/v1/auth/account/phone/verify','/v1/auth/refresh','/v1/auth/logout','/v1/customer/notices','/v1/customer/receipts','/v1/auth/client/receipts/preference','/v1/auth/client/receipts/preference','/v1/atlas/client/receipts','/v1/customer/objects','/v1/customer/objects','/v1/customer/objects','/v1/customer/objects','/v1/customer/notices'])
  assert.match(client,/request.followRedirects = false/)
  assert.match(client,/_origin.scheme != 'https'/)
  assert.doesNotMatch(client,/badCertificateCallback|\/v1\/opoint|localStorage/)
  assert.match(read('apps/oweb/index.html'),/Atlas Web · Staff management/)
  assert.match(read('apps/otya-client/pubspec.yaml'),/name: otya_client/)
})

test('phone ownership stays opt-in, uses OID state, and never discloses the phone in /auth/me',()=>{
  const client=read('apps/otya-client/lib/customer_api.dart')
  const ui=read('apps/otya-client/lib/main.dart')
  const auth=read('auth-worker/src/index.ts')
  const me=auth.slice(auth.indexOf('async function handleGetMe('),auth.indexOf('/** PATCH /auth/me'))
  assert.match(me,/phone_verified: Boolean\(user\.phone_number && user\.phone_verified_at\)/)
  assert.match(me,/phone_verification_available: user\.is_verified === 1[\s\S]*?EGOSMS_ENABLED[\s\S]*?OID_SHARED_PHONE_VERIFICATION_ENABLED/)
  assert.doesNotMatch(me,/phone_number\s*:/)
  assert.match(client,/operation == CustomerOperation\.verifyPhone && error\.code == 'PHONE_CODE_INVALID'/)
  assert.match(client,/operation\.method != 'GET'/)
  assert.match(ui,/profile\?\['phone_verification_available'\] == true/)
  assert.equal((ui.match(/widget\.account\.requestPhoneVerification\(/g)??[]).length,1)
  assert.match(ui,/OutlinedButton\(onPressed: busy \? null : \(\) => perform\(\(\) async \{\s*final result = await widget\.account\.requestPhoneVerification/)
})


