import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../auth-worker/src/production-entrypoint.ts', import.meta.url), 'utf8')

test('production auth fails closed when identity schema is unavailable', () => {
  assert.match(source, /import \{ assertSchemaReady, assertAccountEmailOtpSchemaReady, assertEmailLoginOtpSchemaReady, type D1Database(?:, type UserRow)? \} from '\.\/db'/)
  assert.match(source, /let identitySchemaReady: Promise<void> \| null = null/)
  assert.match(source, /identitySchemaReady = assertSchemaReady\(env\.AUTH_DB\)\.catch/)
  assert.match(source, /identitySchemaReady = null/)
  assert.match(source, /AUTH_SCHEMA_UNAVAILABLE/)
  assert.match(source, /assertEmailLoginOtpSchemaReady\(env\.AUTH_DB\)/)
  assert.match(source, /EMAIL_OTP_SCHEMA_UNAVAILABLE/)
  assert.match(source, /assertAccountEmailOtpSchemaReady\(env\.AUTH_DB\)/)
  assert.match(source, /ACCOUNT_OTP_SCHEMA_UNAVAILABLE/)
  assert.match(source, /Otya Account is temporarily unavailable/)
  assert.match(source, /503/)
})

test('schema readiness guards session-creating identity writes and account OTP mutations', () => {
  assert.match(source, /function createsIdentitySession\(request: Request, url: URL\)/)
  assert.match(source, /\['\/auth\/register', '\/auth\/login', '\/auth\/google'\]/)
  assert.match(source, /if \(createsIdentitySession\(request, url\)\) \{/)
})

test('security and provider handlers run before schema readiness', () => {
  const adminIndex = source.indexOf("url.pathname.startsWith('/auth/admin/')")
  const telegramIndex = source.indexOf("url.pathname.startsWith('/auth/telegram/')")
  const schemaIndex = source.indexOf('if (createsIdentitySession(request, url))')
  assert.ok(adminIndex >= 0 && adminIndex < schemaIndex)
  assert.ok(telegramIndex >= 0 && telegramIndex < schemaIndex)
})
