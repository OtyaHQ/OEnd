import test from 'node:test'
import assert from 'node:assert/strict'
import { getTelegramWebhookInfo } from '../src/lib/telegram-bot.mjs'

test('Telegram webhook diagnostics retain status and API code without logging credentials or description', async () => {
  const originalFetch = globalThis.fetch
  const fakeToken = 'test-only-telegram-token-never-log'
  globalThis.fetch = async (input) => {
    const url = String(input)
    assert.ok(url.startsWith('https://api.telegram.org/bot'))
    assert.ok(url.endsWith('/getWebhookInfo'))
    return new Response(JSON.stringify({
      ok: false,
      error_code: 401,
      description: 'Unauthorized',
    }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    let failure
    try {
      await getTelegramWebhookInfo({
        TELEGRAM_BOT_TOKEN: { get: async () => fakeToken },
      })
    } catch (error) {
      failure = error
    }
    assert.ok(failure instanceof Error)
    assert.match(failure.message, /HTTP 401, API error 401/)
    assert.equal(failure.name, 'TelegramApiError')
    assert.equal(failure.httpStatus, 401)
    assert.equal(failure.apiErrorCode, 401)
    assert.doesNotMatch(failure.message, /test-only-telegram-token-never-log|Unauthorized/)
  } finally {
    globalThis.fetch = originalFetch
  }
})
