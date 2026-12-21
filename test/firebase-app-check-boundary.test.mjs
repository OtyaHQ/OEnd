import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/firebase_app_check.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } })
const { verifyFirebaseAppCheck, appCheckEnforced } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)

const project = '123456789'
const app = '1:123456789:android:abcdef'
const env = { FIREBASE_PROJECT_NUMBER: project, FIREBASE_ANDROID_APP_ID: app }
const now = Math.floor(Date.now() / 1000)
const base = { iss: `https://firebaseappcheck.googleapis.com/${project}`, aud: [`projects/${project}`, 'projects/example'], sub: app, iat: now - 10, exp: now + 3600 }
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const header = encode({ alg: 'RS256', typ: 'JWT', kid: 'fixture' })
const fake = claims => `${header}.${encode(claims)}.AA`
const request = token => new Request('https://example.invalid/api', { headers: token ? { 'X-Firebase-AppCheck': token } : {} })

test('App Check fails closed without explicit app identity and rejects invalid claims without network fetch', async t => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  let calls = 0
  globalThis.fetch = async () => { calls++; throw new Error('unexpected network') }
  assert.equal((await verifyFirebaseAppCheck(request(fake(base)), { FIREBASE_PROJECT_NUMBER: project })).reason, 'app-id-not-configured')
  assert.equal((await verifyFirebaseAppCheck(request(), env)).reason, 'missing-token')
  for (const [claims, reason] of [
    [{ ...base, sub: 'other-app' }, 'wrong-app-id'],
    [{ ...base, sub: undefined }, 'wrong-app-id'],
    [{ ...base, iss: 'https://wrong.invalid' }, 'wrong-issuer'],
    [{ ...base, aud: ['projects/123'] }, 'wrong-audience'],
    [{ ...base, aud: `projects/${project}` }, 'wrong-audience'],
    [{ ...base, exp: String(base.exp) }, 'expired'],
    [{ ...base, exp: now }, 'expired'],
    [{ ...base, iat: undefined }, 'invalid-issued-at'],
    [{ ...base, iat: now + 300 }, 'invalid-issued-at'],
  ]) assert.equal((await verifyFirebaseAppCheck(request(fake(claims)), env)).reason, reason)
  assert.equal((await verifyFirebaseAppCheck(request('a'.repeat(8193)), env)).reason, 'invalid-jwt-shape')
  assert.equal(calls, 0)
  assert.equal(appCheckEnforced(env), false)
  assert.equal(appCheckEnforced({ ...env, FIREBASE_APP_CHECK_MODE: 'enforce' }), true)
})

test('App Check validates an actual RSA-signed token and rejects bad signatures', async t => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  const key = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', key.publicKey)
  let calls = 0
  globalThis.fetch = async url => { calls++; assert.equal(url, 'https://firebaseappcheck.googleapis.com/v1/jwks'); return Response.json({ keys: [{ ...jwk, kid: 'fixture' }] }) }
  const unsigned = `${header}.${encode(base)}`
  const sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.privateKey, new TextEncoder().encode(unsigned))).toString('base64url')
  const result = await verifyFirebaseAppCheck(request(`${unsigned}.${sig}`), env)
  assert.deepEqual(result, { configured: true, present: true, valid: true, appId: app })
  assert.equal((await verifyFirebaseAppCheck(request(fake(base)), env)).valid, false)
  assert.equal(calls, 2)
})
