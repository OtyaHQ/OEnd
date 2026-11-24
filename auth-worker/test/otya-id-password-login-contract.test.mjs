import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('OID password login supports public Otya IDs while preserving Omy email login', () => {
  const auth = read('src/index.ts')
  const db = read('src/db.ts')
  const start = auth.indexOf('async function handleLogin')
  const end = auth.indexOf('/** POST /auth/refresh */', start)
  assert.ok(start >= 0 && end > start)
  const handler = auth.slice(start, end)

  assert.match(handler, /body\.identifier \?\? body\.otya_id \?\? body\.email/)
  assert.match(handler, /getUserByOtyaId\(env\.AUTH_DB, normalizedIdentifier\)/)
  assert.match(handler, /getUserByEmail\(env\.AUTH_DB, normalizedIdentifier\)/)
  assert.match(handler, /\^3id\[0-9\]\{5\}\$/i)
  assert.match(handler, /\^2IS\[0-9\]\{8\}\$/i)
  assert.match(handler, /const loginKey = user\?\.id \?\? await sha256Hex\(normalizedIdentifier\)/)
  assert.match(handler, /getLoginAttempts\(env\.AUTH_KV, loginKey\)/)
  assert.match(handler, /incrementLoginAttempts\(env\.AUTH_KV, loginKey\)/)
  assert.match(handler, /resetLoginAttempts\(env\.AUTH_KV, loginKey\)/)
  assert.match(handler, /otya_id: user\.otya_id/)
  assert.match(handler, /jsonErr\('Invalid email or password', env, 401\)/)
  assert.match(db, /export async function getUserByOtyaId/)
})

test('public Otya ID remains separate from the internal identity primary key', () => {
  const db = read('src/db.ts')
  assert.match(db, /id:\s+string/)
  assert.match(db, /otya_id:\s+string/)
  assert.match(db, /users\.id remains the private\/internal primary key/)
  assert.match(db, /Format: 3id#####/)
  assert.match(db, /Existing 2IS######## identifiers are retained as legacy aliases/)
  assert.match(db, /CREATE UNIQUE INDEX IF NOT EXISTS idx_users_otya_id/)
})
