import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const source = readFileSync(new URL('../src/egosms.ts', import.meta.url), 'utf8')
const { sendEgoSms, getEgoSmsLocalBalance, inspectEgoSmsReadiness, EgoSmsConfigurationError, EgoSmsOutcomeUnknownError, EgoSmsRejectedError } =
  await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64'))
const env = { EGOSMS_ENABLED: 'true', EGOSMS_WEBHOOK_PATH_TOKEN: { async get() { return 'a'.repeat(64) } }, EGOSMS_USERNAME: { async get() { return 'fixture-user' } }, EGOSMS_PASSWORD: { async get() { return 'fixture-pass' } } }
const phone = '+256700111222'

test('one accepted SMS uses the fixed host, Uganda format and rejects redirects', async t => {
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests++
    assert.equal(url, 'https://comms.egosms.co/api/v1/json/')
    assert.equal(init.redirect, 'error')
    assert.deepEqual(JSON.parse(init.body), { method: 'SendSms', userdata: { username: 'fixture-user', password: 'fixture-pass' }, msgdata: [{ number: '256700111222', message: 'Fixture', priority: 1 }] })
    return Response.json({ Status: 'OK', MsgFollowUpUniqueCode: 'fixture-tracking', Cost: '50' })
  })
  assert.deepEqual(await sendEgoSms(env, phone, 'Fixture'), { trackingCode: 'fixture-tracking', cost: 50 })
  assert.equal(requests, 1)
})

test('disabled SMS never calls provider', async t => {
  t.mock.method(globalThis, 'fetch', async () => { assert.fail('unexpected provider call') })
  await assert.rejects(sendEgoSms({ ...env, EGOSMS_ENABLED: 'false' }, phone, 'Fixture'), EgoSmsConfigurationError)
})

test('missing, malformed or unavailable callback credentials cannot spend SMS credit', async t => {
  t.mock.method(globalThis, 'fetch', async () => { assert.fail('unexpected provider call') })
  for (const callbackToken of [undefined, '', 'a'.repeat(47), 'a'.repeat(49), 'a'.repeat(63), 'a'.repeat(65), 'z'.repeat(64), { async get() { throw new Error('unavailable') } }]) {
    await assert.rejects(sendEgoSms({ ...env, EGOSMS_WEBHOOK_PATH_TOKEN: callbackToken }, phone, 'Fixture'), EgoSmsConfigurationError)
  }
})

test('unknown, invalid, and oversized responses never trigger a blind retry', async t => {
  let requests = 0
  const fixtures = [
    () => new Response('not-json'),
    () => new Response('x'.repeat(65537)),
    () => new Response('{}', { headers: { 'Content-Length': '65537' } }),
    () => Response.json({ Status: 'OK' }),
    () => Response.json({ Status: 'OK', MsgFollowUpUniqueCode: 'fixture' }, { status: 500 }),
    () => { throw new Error('network ambiguity') },
  ]
  t.mock.method(globalThis, 'fetch', async () => { const factory = fixtures[requests++]; return factory() })
  for (let i = 0; i < fixtures.length; i++) await assert.rejects(sendEgoSms(env, phone, 'Fixture'), EgoSmsOutcomeUnknownError)
  assert.equal(requests, fixtures.length)
})

test('API-level explicit rejection is distinct from unknown outcome', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ Status: 'Failed' }))
  await assert.rejects(sendEgoSms(env, phone, 'Fixture'), EgoSmsRejectedError)
})

test('wallet balance is read-only and never accepts an empty or negative balance', async t => {
  const values = [0, '20', '', -1]
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.deepEqual(JSON.parse(init.body), { method: 'Balance', userdata: { username: 'fixture-user', password: 'fixture-pass' }, walletType: 'Local' })
    return Response.json({ Status: 'OK', Balance: values[calls++] })
  })
  assert.equal(await getEgoSmsLocalBalance(env), 0)
  assert.equal(await getEgoSmsLocalBalance(env), 20)
  await assert.rejects(getEgoSmsLocalBalance(env), EgoSmsOutcomeUnknownError)
  await assert.rejects(getEgoSmsLocalBalance(env), EgoSmsOutcomeUnknownError)
})

test('deadline covers stalled response-body consumption', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({ start() {} })))
  const operation = sendEgoSms(env, phone, 'Fixture')
  const rejected = assert.rejects(operation, EgoSmsOutcomeUnknownError)
  // Allow async secret resolution and provider body consumption to start.
  for (let i = 0; i < 10; i++) await Promise.resolve()
  t.mock.timers.tick(10001)
  await rejected
})

test('HTTP gateway failure with provider Failed text is still an unknown send outcome', async t => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return Response.json({ Status: 'Failed' }, { status: 503 })
  })
  await assert.rejects(sendEgoSms(env, phone, 'Fixture'), EgoSmsOutcomeUnknownError)
  assert.equal(calls, 1)
})

test('negative or nonfinite cost does not invalidate an accepted delivery but is never recorded', async t => {
  const costs = [-1, '-5', 'Infinity', '0']
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    Status: 'OK', MsgFollowUpUniqueCode: 'fixture-tracking', Cost: costs[calls++],
  }))
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(await sendEgoSms(env, phone, 'Fixture'), { trackingCode: 'fixture-tracking' })
  }
  assert.deepEqual(await sendEgoSms(env, phone, 'Fixture'), { trackingCode: 'fixture-tracking', cost: 0 })
  assert.equal(calls, 4)
})


test('readiness monitor is opt-in, does not send, and reports only privacy-minimal categories', async t => {
  let calls = 0
  const balances = [0, 100, '2000', 'invalid']
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.equal(JSON.parse(init.body).method, 'Balance')
    return Response.json({ Status: 'OK', Balance: balances[calls++] })
  })
  assert.equal(await inspectEgoSmsReadiness(env), null)
  assert.equal(calls, 0)
  const probe = { ...env, EGOSMS_ENABLED: 'false', EGOSMS_MONITOR_ENABLED: 'true', EGOSMS_WEBHOOK_PATH_TOKEN: 'a'.repeat(47) }
  for (const wallet of ['empty', 'low', 'funded']) {
    assert.deepEqual(await inspectEgoSmsReadiness(probe), { provider: 'available', wallet, callbackFormat: 'invalid', callbackStatus: 'invalid-format', sendingEnabled: false })
  }
  assert.deepEqual(await inspectEgoSmsReadiness(probe), { provider: 'unavailable', wallet: 'unknown', callbackFormat: 'invalid', callbackStatus: 'invalid-format', failureReason: 'transport-or-response', failureDetail: 'invalid-balance', sendingEnabled: false })
  assert.equal(calls, 4)
})

test('readiness monitor distinguishes provider rejection without disclosing a response', async t => {
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.equal(JSON.parse(init.body).method, 'Balance')
    return Response.json({ Status: 'Failed', Message: 'fixture-sensitive-provider-response' })
  })
  assert.deepEqual(await inspectEgoSmsReadiness({ ...env, EGOSMS_MONITOR_ENABLED: true }), {
    provider: 'rejected', wallet: 'unknown', callbackFormat: 'valid', callbackStatus: 'valid', failureReason: 'provider-rejected', sendingEnabled: true,
  })
})


test('readiness identifies inaccessible or empty bindings without exposing credentials or calling provider', async t => {
  t.mock.method(globalThis, 'fetch', async () => assert.fail('unexpected provider call'))
  for (const [binding, callbackStatus] of [
    [undefined, 'missing'],
    ['', 'empty'],
    [{ async get() { throw new Error('fixture-private-error') } }, 'unavailable'],
  ]) {
    const result = await inspectEgoSmsReadiness({ ...env, EGOSMS_MONITOR_ENABLED: true, EGOSMS_USERNAME: binding, EGOSMS_WEBHOOK_PATH_TOKEN: binding })
    assert.deepEqual(result, { provider: 'unavailable', wallet: 'unknown', callbackFormat: 'invalid', callbackStatus, failureReason: 'configuration', sendingEnabled: true })
  }
})


test('readiness reports only fixed failure categories, never provider text', async t => {
  const fixtures = [
    ['network', () => { throw new Error('fixture-private-network-details') }],
    ['http-error', () => new Response('fixture-private-http-body', { status: 503 })],
    ['response-size', () => new Response('x'.repeat(65537))],
    ['response-format', () => new Response('fixture-private-non-json')],
    ['response-read', () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('fixture-private-reader')) } }))],
    ['unexpected-status', () => Response.json({ Status: 'fixture-private-status' })],
    ['invalid-balance', () => Response.json({ Status: 'OK', Balance: 'fixture-private-balance' })],
  ]
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => fixtures[calls++][1]())
  for (const [failureDetail] of fixtures) {
    assert.deepEqual(await inspectEgoSmsReadiness({ ...env, EGOSMS_MONITOR_ENABLED: true }), {
      provider: 'unavailable', wallet: 'unknown', callbackFormat: 'valid', callbackStatus: 'valid',
      failureReason: 'transport-or-response', failureDetail, sendingEnabled: true,
    })
  }
  assert.equal(calls, fixtures.length)
})

test('readiness identifies the deadline without retrying or exposing an error message', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return new Promise(() => {})
  })
  const operation = inspectEgoSmsReadiness({ ...env, EGOSMS_MONITOR_ENABLED: true })
  for (let i = 0; i < 15; i++) await Promise.resolve()
  t.mock.timers.tick(10001)
  assert.deepEqual(await operation, {
    provider: 'unavailable', wallet: 'unknown', callbackFormat: 'valid', callbackStatus: 'valid',
    failureReason: 'transport-or-response', failureDetail: 'deadline', sendingEnabled: true,
  })
  assert.equal(calls, 1)
})


test('OID compatibility configuration supports strict redirect rejection', () => {
  const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
  const date = config.match(/^compatibility_date\s*=\s*"([^"]+)"/m)?.[1]
  assert.ok(date, 'OID must explicitly pin its compatibility date')
  assert.ok(date >= '2026-12-22' || /^compatibility_flags\s*=\s*\[[^\]]*"fetch_redirect_error"/m.test(config),
    'OID must opt into fetch redirect error mode before the default compatibility date')
})


test('existing and rotated callback formats both permit one send and report valid readiness', async t => {
  const methods = []
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const { method } = JSON.parse(init.body)
    methods.push(method)
    return method === 'SendSms'
      ? Response.json({ Status: 'OK', MsgFollowUpUniqueCode: 'fixture-tracking' })
      : Response.json({ Status: 'OK', Balance: '3000' })
  })
  for (const length of [48, 64]) {
    const configured = { ...env, EGOSMS_MONITOR_ENABLED: true, EGOSMS_WEBHOOK_PATH_TOKEN: 'b'.repeat(length) }
    assert.deepEqual(await sendEgoSms(configured, phone, 'Fixture'), { trackingCode: 'fixture-tracking' })
    assert.deepEqual(await inspectEgoSmsReadiness(configured), { provider: 'available', wallet: 'funded', callbackFormat: 'valid', callbackStatus: 'valid', sendingEnabled: true })
  }
  assert.deepEqual(methods, ['SendSms', 'Balance', 'SendSms', 'Balance'])
})


test('a provider acceptance is conclusive only with a callback-compatible tracking code', async t => {
  const invalid = ['short', 'spaces inside', 'a'.repeat(257), 'bad/track-code', 'invalid\ntracking']
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    Status: 'OK', MsgFollowUpUniqueCode: invalid[calls++],
  }))
  for (const _ of invalid) {
    await assert.rejects(sendEgoSms(env, phone, 'Fixture'), { name: 'EgoSmsOutcomeUnknownError', detail: 'missing-tracking' })
  }
  assert.equal(calls, invalid.length)
})
