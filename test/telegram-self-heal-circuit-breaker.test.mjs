import test from 'node:test'
import assert from 'node:assert/strict'
import { runWithTelegramWebhookAuthCircuitBreaker } from '../src/lib/telegram-webhook-self-heal.mjs'

const MARKER_KEY = 'telegram:webhook:auth-rejected:v1'

function createEnvironment(initialToken) {
  let token = initialToken
  const values = new Map()
  const env = {
    TELEGRAM_BOT_TOKEN: { get: async () => token },
    KV: {
      async get(key) { return values.get(key) ?? null },
      async put(key, value) { values.set(key, value) },
      async delete(key) { values.delete(key) },
    },
  }
  return {
    env,
    values,
    setToken(value) { token = value },
  }
}

function unauthorizedError() {
  const error = new Error('Telegram getWebhookInfo failed (HTTP 401, API error 401)')
  error.name = 'TelegramApiError'
  error.httpStatus = 401
  error.apiErrorCode = 401
  return error
}

test('a Telegram 401 is recorded as a one-way circuit breaker for the same bot token', async () => {
  const { env, values } = createEnvironment('TEST_TELEGRAM_TOKEN_DO_NOT_STORE')
  let calls = 0

  await assert.rejects(
    runWithTelegramWebhookAuthCircuitBreaker(env, async () => {
      calls += 1
      throw unauthorizedError()
    }),
    /HTTP 401, API error 401/,
  )

  assert.equal(calls, 1)
  const marker = JSON.parse(values.get(MARKER_KEY))
  assert.ok(marker.fingerprint)
  assert.equal(JSON.stringify(marker).includes('TEST_TELEGRAM_TOKEN_DO_NOT_STORE'), false)

  const skipped = await runWithTelegramWebhookAuthCircuitBreaker(env, async () => {
    calls += 1
    return 'should not run'
  })

  assert.deepEqual(skipped, { skipped: true, reason: 'telegram_credential_rejected' })
  assert.equal(calls, 1)
})

test('the self-heal retries automatically after the Telegram bot token changes', async () => {
  const { env, values, setToken } = createEnvironment('OLD_REJECTED_TOKEN')
  let calls = 0

  await assert.rejects(
    runWithTelegramWebhookAuthCircuitBreaker(env, async () => {
      calls += 1
      throw unauthorizedError()
    }),
    /HTTP 401/,
  )
  const oldFingerprint = JSON.parse(values.get(MARKER_KEY)).fingerprint

  setToken('NEW_ROTATED_TOKEN')
  await assert.rejects(
    runWithTelegramWebhookAuthCircuitBreaker(env, async () => {
      calls += 1
      throw unauthorizedError()
    }),
    /HTTP 401/,
  )

  const newFingerprint = JSON.parse(values.get(MARKER_KEY)).fingerprint
  assert.notEqual(newFingerprint, oldFingerprint)
  assert.equal(calls, 2)
})

test('an authorised forced check bypasses and clears the circuit breaker', async () => {
  const { env, values } = createEnvironment('FORCE_RETRY_TOKEN')
  await assert.rejects(
    runWithTelegramWebhookAuthCircuitBreaker(env, async () => {
      throw unauthorizedError()
    }),
    /HTTP 401/,
  )
  assert.ok(values.has(MARKER_KEY))

  const result = await runWithTelegramWebhookAuthCircuitBreaker(
    env,
    async () => 'webhook checked',
    { force: true },
  )

  assert.deepEqual(result, { skipped: false, result: 'webhook checked' })
  assert.equal(values.has(MARKER_KEY), false)
})

test('temporary non-authentication failures are not circuit-broken', async () => {
  const { env, values } = createEnvironment('TEMPORARY_FAILURE_TOKEN')
  let calls = 0

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await assert.rejects(
      runWithTelegramWebhookAuthCircuitBreaker(env, async () => {
        calls += 1
        const error = new Error('upstream temporarily unavailable')
        error.httpStatus = 503
        throw error
      }),
      /temporarily unavailable/,
    )
  }

  assert.equal(calls, 2)
  assert.equal(values.has(MARKER_KEY), false)
})
