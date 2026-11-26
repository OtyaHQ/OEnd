import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('OID Opoint account-event route is private and service-token protected', () => {
  const source = read('src/production-entrypoint.ts')
  assert.ok(source.includes("url.pathname !== OPOINT_ACCOUNT_EVENT_PATH"))
  assert.ok(source.includes("request.headers.get('x-otya-service') !== 'opoint'"))
  assert.ok(source.includes('env.OPOINT_INVITE_SERVICE_TOKEN'))
  assert.ok(source.includes('matchesInternalServiceSecret'))
  assert.ok(source.includes("request.method !== 'POST'"))
  assert.ok(source.includes('new TextEncoder().encode(rawBody).byteLength > 4096'))
})

test('OID resolves transactional recipients from verified account records, not caller-supplied email', () => {
  const source = read('src/production-entrypoint.ts')
  assert.ok(source.includes("'SELECT email,name,is_verified FROM users WHERE id = ? LIMIT 1'"))
  assert.ok(source.includes("Number(recipient?.is_verified ?? 0) !== 1"))
  assert.ok(source.includes("request.headers.get('x-otya-service-token')"))
  const handler = source.slice(source.indexOf('async function handleOpointStaffAccountEvent'), source.indexOf('async function handleOtyaNextOpsEmail'))
  assert.ok(handler.includes('identitySubject'))
  assert.ok(handler.includes('recipient?.email'))
  assert.equal(handler.includes('body.email'), false, 'callers must not choose a transactional recipient')
})

test('OID restricts Opoint event types and matches each event to its expected membership state', () => {
  const source = read('src/production-entrypoint.ts')
  for (const value of ['INVITATION_ACCEPTED','MEMBERSHIP_ACTIVATED','MEMBERSHIP_SUSPENDED','MEMBERSHIP_RESUMED','MEMBERSHIP_REVOKED']) {
    assert.ok(source.includes(value))
  }
  assert.ok(source.includes("if (allowedStatuses[eventType] !== status)"))
  assert.ok(source.includes("OPOINT_ACCOUNT_ROLES.has(role)"))
})

test('OID account notice uses the shared Otya sender and a stable provider idempotency key', () => {
  const source = read('src/production-entrypoint.ts')
  assert.ok(source.includes("from: 'Otya <noreply@otya.site>'"))
  assert.ok(source.includes("idempotencyKey: 'opoint/account-event/' + eventKey"))
  assert.ok(source.includes("tags: [{ name: 'product', value: 'opoint' }"))
})

test('OID production router dispatches the private account-event handler', () => {
  const source = read('src/production-entrypoint.ts')
  assert.ok(source.includes('const opointAccountEventResponse = await handleOpointStaffAccountEvent(request, env)'))
  assert.ok(source.includes('if (opointAccountEventResponse) return opointAccountEventResponse'))
})
