const TELEGRAM_API = 'https://api.telegram.org'
const CHANNEL = '@otyaplayer'

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function clean(value, max = 4096) {
  return String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max)
}

async function secretValue(binding, name) {
  if (!binding || typeof binding.get !== 'function') throw new Error(`${name} is unavailable`)
  const value = await binding.get()
  if (!value) throw new Error(`${name} is unavailable`)
  return value
}

function constantTimeEqual(a, b) {
  const left = new TextEncoder().encode(String(a ?? ''))
  const right = new TextEncoder().encode(String(b ?? ''))
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i]
  return diff === 0
}

async function telegramApi(method, body, env) {
  const token = await secretValue(env.TELEGRAM_BOT_TOKEN, 'Telegram bot credential')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || data?.ok !== true) {
      const errorCode = Number.isSafeInteger(data?.error_code) ? data.error_code : 'unknown'
      const error = new Error(`Telegram ${method} failed (HTTP ${response.status}, API error ${errorCode})`)
      error.name = 'TelegramApiError'
      error.httpStatus = response.status
      error.apiErrorCode = errorCode
      throw error
    }
    return data.result
  } finally {
    clearTimeout(timeout)
  }
}

export async function sendTelegramMessage(chatId, text, env, options = {}) {
  return telegramApi('sendMessage', {
    chat_id: chatId,
    text: String(text ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 4096),
    link_preview_options: { is_disabled: true },
    ...options,
  }, env)
}

export async function sendTelegramReleaseCard(chatId, caption, env) {
  return telegramApi('sendPhoto', {
    chat_id: chatId,
    photo: 'https://otya.site/otya-release-card.jpg',
    caption,
    reply_markup: { inline_keyboard: [
      [{ text: 'Download Omy Play', url: 'https://otya.site/download/omy-play' }],
      [{ text: 'Help & feedback', url: 'https://t.me/OtyaPlayerBot' }],
    ] },
  }, env)
}

export async function setTelegramWebhook(env) {
  const secret = await secretValue(env.TELEGRAM_WEBHOOK_SECRET, 'Telegram webhook secret')
  return telegramApi('setWebhook', {
    url: 'https://otya.site/api/telegram/webhook',
    secret_token: secret,
    allowed_updates: ['message', 'edited_message', 'channel_post', 'callback_query'],
  }, env)
}

export async function getTelegramWebhookInfo(env) {
  return telegramApi('getWebhookInfo', {}, env)
}

export async function sendOtyaChannelAnnouncement(text, env) {
  return sendTelegramMessage(CHANNEL, text, env)
}

function commandReply(text) {
  if (text === '/start' || text.startsWith('/start ')) return {
    text: 'OTYA uses this bot only for product announcements, release posts and event notifications. Follow @otyaplayer for public updates.',
  }
  if (text === '/help') return {
    text: 'This bot is an announcement channel only. Use /updates to check the latest public release and /privacy to read OTYA privacy information. Sign-in and account security are handled on OTYA websites, not in Telegram.',
  }
  if (text === '/privacy') return { text: 'OTYA Privacy: https://otya.site/privacy' }
  return null
}

async function dynamicCommandReply(text) {
  if (text !== '/updates') return null
  const response = await fetch('https://otya.site/api/bootstrap', {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) return 'OTYA public update information is temporarily unavailable. Follow @otyaplayer for release posts and events.'
  const data = await response.json().catch(() => ({}))
  const release = data?.release ?? data?.latest ?? data
  if (release?.published === false) return 'There is no public OTYA release yet. Follow @otyaplayer for announcements and event updates.'
  const version = clean(release?.version ?? release?.versionName, 80)
  return version
    ? `Current public OTYA release: ${version}. Follow @otyaplayer for release notes and events.`
    : 'Follow @otyaplayer for public release posts and event updates.'
}

async function reserveTelegramUpdate(updateId, env) {
  if (!env.DB?.prepare || !Number.isSafeInteger(updateId)) {
    throw new Error('Telegram update receipt storage unavailable')
  }
  const result = await env.DB.prepare(
    "INSERT OR IGNORE INTO telegram_update_receipts (update_id, status) VALUES (?, 'processing')",
  ).bind(updateId).run()
  return result?.meta?.changes === 1
}

async function finishTelegramUpdate(updateId, status, env, error = '') {
  if (!env.DB?.prepare || !Number.isSafeInteger(updateId)) return
  const detail = clean(error, 300) || null
  try {
    await env.DB.prepare(`
      UPDATE telegram_update_receipts
      SET status = ?, completed_at = CURRENT_TIMESTAMP, last_error = ?
      WHERE update_id = ?
    `).bind(status, detail, updateId).run()
  } catch (ledgerError) {
    console.error('[telegram] could not finalize update receipt:', ledgerError instanceof Error ? ledgerError.message : 'unknown error')
  }
}

async function processPrivateMessage(message, env) {
  if (!message || message?.from?.is_bot === true || message?.chat?.type !== 'private') return
  const chatId = message?.chat?.id
  const text = clean(message?.text, 3000)
  if (!chatId || !text) return

  const reply = commandReply(text)
  const dynamic = reply ? null : await dynamicCommandReply(text).catch(() => null)
  const response = reply?.text ?? dynamic
    ?? 'This bot is for OTYA announcements, release posts and event notifications only. Follow @otyaplayer for public updates.'
  await sendTelegramMessage(chatId, response, env)
}

export async function handleTelegramWebhook(request, env, ctx) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  let expected
  try { expected = await secretValue(env.TELEGRAM_WEBHOOK_SECRET, 'Telegram webhook secret') }
  catch { return json({ error: 'Telegram webhook is not configured' }, 503) }
  const provided = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || ''
  if (!constantTimeEqual(provided, expected)) return json({ error: 'Unauthorized' }, 401)
  const update = await request.json().catch(() => null)
  if (!update || !Number.isSafeInteger(update.update_id)) return json({ ok: true })

  let claimed
  try {
    claimed = await reserveTelegramUpdate(update.update_id, env)
  } catch (error) {
    console.error('[telegram] update receipt reservation failed:', error instanceof Error ? error.message : 'unknown error')
    return json({ error: 'Telegram webhook receipt storage unavailable' }, 503)
  }
  if (!claimed) return json({ ok: true, duplicate: true })

  const work = async () => {
    try {
      if (update.callback_query?.id) {
        await telegramApi('answerCallbackQuery', { callback_query_id: update.callback_query.id }, env).catch(() => undefined)
      }
      const message = update.message ?? update.edited_message
      await processPrivateMessage(message, env)
      await finishTelegramUpdate(update.update_id, 'done', env)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown error'
      console.error('[telegram] update processing failed:', detail)
      await finishTelegramUpdate(update.update_id, 'failed', env, detail)
    }
  }
  if (ctx?.waitUntil) ctx.waitUntil(work())
  else await work()
  return json({ ok: true })
}

export async function handleTelegramAdmin(request, env, action) {
  if (action === 'test') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const body = await request.json().catch(() => ({}))
    if (body?.destination !== 'channel') return json({ error: 'Unsupported destination' }, 400)
    const text = clean(body?.text, 3000)
    if (!text) return json({ error: 'text is required' }, 400)
    const result = await sendOtyaChannelAnnouncement(text, env)
    return json({ ok: true, message_id: result?.message_id ?? null })
  }
  if (action === 'webhook') {
    if (request.method === 'POST') {
      const result = await setTelegramWebhook(env)
      return json({ ok: true, webhook_registered: Boolean(result) })
    }
    if (request.method === 'GET') {
      const info = await getTelegramWebhookInfo(env)
      return json({
        ok: true,
        url: info?.url ?? '',
        pending_update_count: Number(info?.pending_update_count ?? 0),
        last_error_date: info?.last_error_date ?? null,
      })
    }
    return json({ error: 'Method not allowed' }, 405)
  }
  return json({ error: 'Not found' }, 404)
}
