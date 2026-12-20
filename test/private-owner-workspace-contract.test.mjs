import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const askPage = readFileSync(new URL('../src/app/ask/page.tsx', import.meta.url), 'utf8')
const router = readFileSync(new URL('../src/production-router.mjs', import.meta.url), 'utf8')
const entry = readFileSync(new URL('../src/entrypoint.mjs', import.meta.url), 'utf8')
const ownerUi = readFileSync(new URL('../src/app/admin/ai/ConsoleClient.tsx', import.meta.url), 'utf8')

test('O deep links open the authenticated private owner workspace', () => {
  assert.match(askPage, /redirect\('\/admin\/ai'\)/)
  assert.match(router, /\['o', '\/admin\/ai\/'\]/)
  assert.match(router, /redirectToHost\(url, SPACE_HOST, '\/admin\/ai\/'\)/)
  assert.doesNotMatch(router, /\['o', '\/ask\/'\]/)
})

test('the public AI chat endpoint is deliberately owner-only', () => {
  assert.match(entry, /url\.pathname\.startsWith\('\/api\/ai\/chat'\)/)
  assert.match(entry, /error:'owner_only'/)
  assert.match(entry, /O is a private owner workspace/)
})

test('owner AI APIs require sign-in, administrator role and an elevated session', () => {
  assert.match(entry, /async function forwardAdminAi/)
  assert.match(entry, /if\(!user\)return json\(\{error:'Sign in required'\},401\)/)
  assert.match(entry, /if\(!isAdminUser\(user,env\)\)/)
  assert.match(entry, /hasElevatedAdminSession/)
  assert.match(ownerUi, /getAdminSession/)
  assert.match(ownerUi, /Owner verification is required/)
})

test('public product pages do not expose private owner tools or the private assistant route', () => {
  const publicPages = [
    'src/app/page.tsx',
    'src/app/apps/page.tsx',
    'src/app/company/page.tsx',
    'src/app/help/page.tsx',
    'src/app/docs/page.tsx',
    'src/app/official/page.tsx',
    'src/app/omy-play/page.tsx',
    'src/app/shop/page.tsx',
    'src/app/privacy/page.tsx',
    'src/app/terms/page.tsx',
    'src/app/delete-account/page.tsx',
    'src/app/developers/page.tsx',
    'src/components/SiteFooter.tsx',
  ].map(path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')).join('\n')

  assert.doesNotMatch(publicPages, /Private owner workspace/)
  assert.doesNotMatch(publicPages, /space\.otya\.site\/admin\/ai|\/admin\/ai/)
  assert.doesNotMatch(publicPages, /space\.otya\.site\/ask|href=["'][^"']*\/ask/)
})
