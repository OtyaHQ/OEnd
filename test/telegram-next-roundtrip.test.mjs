import test from 'node:test'
import assert from 'node:assert/strict'
import { handleTelegramWebhook } from '../src/lib/telegram-bot.mjs'

function receiptDb() {
  const receipts = new Map()
  return {
    receipts,
    prepare(sql) {
      const statement = String(sql)
      return {
        bind(...values) {
          return {
            async run() {
              if (statement.includes('INSERT OR IGNORE INTO telegram_update_receipts')) {
                const id = values[0]
                if (receipts.has(id)) return { meta: { changes: 0 } }
                receipts.set(id, { status: 'processing', error: null })
                return { meta: { changes: 1 } }
              }
              if (statement.includes('UPDATE telegram_update_receipts')) {
                const [status, error, id] = values
                receipts.set(id, { status, error })
                return { meta: { changes: 1 } }
              }
              throw new Error('Unexpected receipt SQL')
            },
          }
        },
      }
    },
  }
}

function installTelegramSendMock(t) {
  const originalFetch = globalThis.fetch
  const sent = []
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input)
    if (!url.includes('api.telegram.org/botTEST_TOKEN/sendMessage')) throw new Error(`Unexpected external request: ${url}`)
    sent.push(JSON.parse(init.body))
    return new Response(JSON.stringify({ ok: true, result: { message_id: 91 } }), { status: 200 })
  }
  t.after(() => { globalThis.fetch = originalFetch })
  return sent
}

function setup(t) {
  const DB = receiptDb()
  const sent = installTelegramSendMock(t)
  const env = {
    DB,
    TELEGRAM_WEBHOOK_SECRET: { get: async () => 'webhook-secret' },
    TELEGRAM_BOT_TOKEN: { get: async () => 'TEST_TOKEN' },
  }
  return { env, sent, receipts: DB.receipts }
}

function request(update) {
  return new Request('https://otya.site/api/telegram/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'webhook-secret' },
    body: JSON.stringify(update),
  })
}

test('private messages receive a static announcement-only reply, never an AI response', async t => {
  const { env, sent, receipts } = setup(t)
  const response = await handleTelegramWebhook(request({
    update_id: 1001,
    message: { from: { id: 7 }, chat: { id: 42, type: 'private' }, text: 'Can you help me?' },
  }), env)

  assert.equal(response.status, 200)
  assert.equal((await response.json()).ok, true)
  assert.equal(sent.length, 1)
  assert.match(sent[0].text, /announcements, release posts and event notifications only/i)
  assert.equal(receipts.get(1001)?.status, 'done')
})

test('the /start command points users to public update posts rather than a Mini App', async t => {
  const { env, sent } = setup(t)
  const response = await handleTelegramWebhook(request({
    update_id: 1002,
    message: { from: { id: 8 }, chat: { id: 43, type: 'private' }, text: '/start' },
  }), env)
  assert.equal(response.status, 200)
  assert.match(sent[0].text, /@otyaplayer/)
  assert.doesNotMatch(sent[0].text, /web_app|Mini App|sign in/i)
})

test('channel posts and unrelated group messages do not trigger bot replies', async t => {
  const { env, sent } = setup(t)
  const response = await handleTelegramWebhook(request({
    update_id: 1003,
    channel_post: { message_id: 3, chat: { id: -100100, type: 'channel' }, text: 'Public announcement' },
  }), env)
  assert.equal(response.status, 200)
  assert.deepEqual(sent, [])
})
