import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
test('public Status uses canonical Otya naming and exposes safe service meaning', () => {
  const status=read('src/app/status/page.tsx'), client=read('src/app/status/StatusClient.tsx')
  assert.match(status,/title: 'Otya Status'/)
  assert.match(status,/Otya service availability/)
  assert.match(status,/LiveStatusPanel/)
  assert.match(client,/Local playback/)
  assert.match(client,/device-first/)
  for(const source of [status,client]) assert.doesNotMatch(source,/OTYA|music-provider|D1|KV namespace|R2 bucket|Worker binding|Cloudflare account/)
})
test('public Help teaches the current one-account and verification flow', () => {
  const help=read('src/app/help/page.tsx')
  assert.match(help,/title: 'Help \| Otya'/)
  assert.match(help,/Use your OTYA email and password, a passwordless email code, or Google/)
  assert.match(help,/Registration sends one verification code automatically/)
  assert.match(help,/noreply@otya\.site/)
  assert.match(help,/expire after 10 minutes/)
  assert.match(help,/request one replacement if needed/)
  assert.match(help,/Telegram is used only for public announcements/)
  assert.match(help,/Otya Account & Space/)
  assert.doesNotMatch(help,/\bOID\b/)
  assert.match(help,/Contact Otya/)
  assert.doesNotMatch(help,/use Resend only|Telegram sign-in is not shown until/i)
})

test('customer pages keep infrastructure names and engineering labels behind the service boundary', () => {
  const publicPages = [
    'src/app/page.tsx',
    'src/app/apps/page.tsx',
    'src/app/company/page.tsx',
    'src/app/help/page.tsx',
    'src/app/docs/page.tsx',
    'src/app/developers/page.tsx',
    'src/app/status/page.tsx',
    'src/app/status/StatusClient.tsx',
    'src/app/official/page.tsx',
    'src/app/press/page.tsx',
    'src/app/blog/page.tsx',
    'src/app/terms/page.tsx',
    'src/app/delete-account/page.tsx',
    'src/components/SiteNav.tsx',
    'src/components/SiteFooter.tsx',
  ].map(read).join('\n')

  assert.doesNotMatch(publicPages, /Cloudflare|Resend|Firebase|GitHub|OHub|OEnd|\bOID\b|\bD1\b|\bKV\b|Worker binding|webhook|API key/i)
  assert.doesNotMatch(publicPages, /space\.otya\.site\/admin\/ai|space\.otya\.site\/ask/)
})

test('Privacy explains optional encrypted playlist recovery and its separate deletion', () => {
  const privacy = read('src/app/privacy/page.tsx')
  const deletion = read('src/app/delete-account/page.tsx')
  assert.match(privacy, /Optional playlist recovery/)
  assert.match(privacy, /recovery snapshot contains playlist names/)
  assert.match(privacy, /snapshot is encrypted before it is stored/)
  assert.match(privacy, /does not automatically delete this separate backup/)
  assert.match(privacy, /Service providers and international processing/)
  assert.match(privacy, /website and application hosting, storage and security/)
  assert.match(privacy, /notification delivery and app-integrity checks/)
  assert.match(privacy, /transactional email/)
  assert.doesNotMatch(privacy, /Cloudflare|Firebase|Resend|GitHub/)
  assert.match(deletion, /Me → Playlist backup → Delete Drive backup/)
  assert.match(deletion, /not automatically removed when your Otya account is deleted/)
})
