import { handleSupportEmailAdmin } from './support-email.mjs'
import { sendOtyaOwnerReport } from './oid-mail-client.mjs'

const OTYA_CORE_URL = 'https://otya.site'
const ACTION_TTL_SECONDS = 15 * 60
const PROVIDER_TIMEOUT_MS = 12000
const CANCELLED_MARKER = 'cancelled_by_owner'
const UNCERTAIN_MARKER = 'provider_outcome_unconfirmed'
const ACTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const clean = (value, max = 4000) => String(value ?? '')
  .replace(/[\u0000-\u001f]/g, ' ')
  .trim()
  .slice(0, max)

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  },
})

function authorized(request, env) {
  return Boolean(env.INTERNAL_SECRET)
    && (request.headers.get('X-OTYA-Internal-Secret') || '') === env.INTERNAL_SECRET
}

function actionKey(id) {
  return `owner-action:${id}`
}

function telegramTarget(env) {
  const explicit = clean(env.TELEGRAM_CHANNEL_ID, 120)
  if (explicit) return explicit
  try {
    const url = new URL(env.TELEGRAM_CHANNEL_URL || 'https://t.me/otyaplayer')
    const handle = url.pathname.split('/').filter(Boolean)[0]
    return handle ? `@${handle}` : '@otyaplayer'
  } catch {
    return '@otyaplayer'
  }
}

function normalizeAction(type, payload, env) {
  if (type === 'telegram_post') {
    const text = clean(payload?.text, 3500)
    if (!text) throw new Error('Telegram message is required')
    return {
      type,
      summary: `Post to ${telegramTarget(env)}`,
      payload: { text },
    }
  }

  if (type === 'owner_email') {
    const subject = clean(payload?.subject, 180)
    const text = clean(payload?.text, 12000)
    if (!subject || !text) throw new Error('Email subject and message are required')
    return {
      type,
      summary: `Email ${env.ADMIN_REPORT_EMAIL || 'the OTYA owner'}`,
      payload: { subject, text },
    }
  }

  if (type === 'support_reply') {
    const emailId = clean(payload?.email_id, 200)
    const recipient = clean(payload?.recipient, 300)
    const subject = clean(payload?.subject, 450)
    const reply = clean(payload?.reply, 8000)
    const risk = clean(payload?.risk, 30)
    if (!emailId || !reply) throw new Error('Support email ID and exact reply are required')
    return {
      type,
      summary: recipient
        ? `Reply to ${recipient}${subject ? ` about ${subject}` : ''}`
        : `Reply to support email${subject ? ` about ${subject}` : ''}`,
      // `text` mirrors the exact reply for generic owner-approval clients such
      // as the Next HUD. Execution still uses the dedicated `reply` field.
      payload: { email_id: emailId, recipient, subject, reply, text: reply, risk },
    }
  }

  throw new Error('Unsupported owner action')
}

async function executeTelegram(env, action) {
  if (!env.INTERNAL_SECRET) throw new Error('Otya internal Telegram gateway is not configured')
  const response = await fetch(`${OTYA_CORE_URL}/api/admin/telegram/test`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-OTYA-Internal-Secret': env.INTERNAL_SECRET,
      'X-OTYA-Admin-Action': 'telegram',
    },
    body: JSON.stringify({
      destination: 'channel',
      text: action.payload.text,
    }),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || data?.ok !== true) throw new Error(`Otya Telegram gateway HTTP ${response.status}`)
  return {
    provider: 'telegram',
    message_id: data?.message_id ?? null,
    target: telegramTarget(env),
  }
}

async function executeOwnerEmail(env, action) {
  const result = await sendOtyaOwnerReport(env, {
    subject: action.payload.subject,
    text: action.payload.text,
    idempotencyKey: `o/owner-action/${action.id}`,
  })
  return {
    provider: 'resend',
    email_id: result.emailId,
  }
}

async function executeSupportReply(env, action) {
  if (!env.INTERNAL_SECRET) throw new Error('OTYA internal support channel is not configured')
  const response = await handleSupportEmailAdmin(new Request('https://otya.internal/api/admin/ai/support/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-OTYA-Internal-Secret': env.INTERNAL_SECRET,
    },
    body: JSON.stringify({
      email_id: action.payload.email_id,
      reply: action.payload.reply,
      risk: action.payload.risk,
      idempotency_key: `o/support-reply/${action.id}`,
    }),
  }), env)
  const data = await response.json().catch(() => ({}))
  if (!response.ok || data?.sent !== true) {
    throw new Error(clean(data?.detail || data?.error || `Support reply HTTP ${response.status}`, 300))
  }
  return {
    provider: 'resend',
    email_id: data?.id ?? null,
    to: data?.to ?? action.payload.recipient ?? null,
  }
}

async function execute(env, action) {
  if (action.type === 'telegram_post') return executeTelegram(env, action)
  if (action.type === 'owner_email') return executeOwnerEmail(env, action)
  if (action.type === 'support_reply') return executeSupportReply(env, action)
  throw new Error('Unsupported owner action')
}

async function claimExecution(env, action) {
  if (!env.DB?.prepare) throw new Error('D1 execution guard is not configured')
  const result = await env.DB.prepare(`
    INSERT INTO owner_action_executions (id, action_type, status)
    VALUES (?, ?, 'executing')
    ON CONFLICT(id) DO NOTHING
  `).bind(action.id, action.type).run()
  if (Number(result?.meta?.changes || 0) === 1) return

  const existing = await readExecution(env, action.id)
  throw new Error(`Owner action was already claimed (${executionStatus(existing) || 'unknown'}). Check its status instead of executing it again.`)
}

async function readExecution(env, id) {
  if (!env.DB?.prepare) throw new Error('D1 execution guard is not configured')
  return env.DB.prepare(
    'SELECT status, action_type, completed_at, failed_at, provider, provider_reference, error FROM owner_action_executions WHERE id = ? LIMIT 1',
  ).bind(id).first()
}

function executionStatus(row) {
  if (row?.status === 'failed') return row.error === CANCELLED_MARKER ? 'cancelled' : 'unconfirmed'
  return row?.status || null
}

async function finishExecution(env, action, result) {
  const reference = result?.message_id ?? result?.email_id ?? null
  const saved = await env.DB.prepare(`
    UPDATE owner_action_executions
    SET status = 'completed', completed_at = CURRENT_TIMESTAMP,
        provider = ?, provider_reference = ?, error = NULL
    WHERE id = ? AND status = 'executing'
  `).bind(clean(result?.provider, 40) || null, reference == null ? null : String(reference), action.id).run()
  if (Number(saved?.meta?.changes || 0) !== 1) throw new Error('Owner action completion could not be recorded')
}

async function failExecution(env, action) {
  await env.DB.prepare(`
    UPDATE owner_action_executions
    SET status = 'failed', failed_at = CURRENT_TIMESTAMP, error = ?
    WHERE id = ? AND status = 'executing'
  `).bind(UNCERTAIN_MARKER, action.id).run()
}

function hasExpired(action) {
  const expiresAt = Date.parse(action?.expires_at || '')
  return !Number.isFinite(expiresAt) || expiresAt <= Date.now()
}

async function mirrorAction(env, action) {
  // KV is a presentation cache. D1 alone decides whether an action may run.
  // A cache outage after a provider response must not turn success into failure.
  try { await env.KV.put(actionKey(action.id), JSON.stringify(action), { expirationTtl: 86400 }) }
  catch { console.warn('[owner-action] action cache update unavailable') }
}

async function prepare(env, body) {
  if (!env.KV) throw new Error('KV is required for owner action approval')
  const normalized = normalizeAction(clean(body?.type, 80), body?.payload || {}, env)
  const id = crypto.randomUUID()
  const approvalToken = crypto.randomUUID()
  const now = new Date()
  const record = {
    id,
    approval_token: approvalToken,
    status: 'pending',
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + ACTION_TTL_SECONDS * 1000).toISOString(),
    type: normalized.type,
    summary: normalized.summary,
    payload: normalized.payload,
  }
  await env.KV.put(actionKey(id), JSON.stringify(record), { expirationTtl: ACTION_TTL_SECONDS })
  return {
    id,
    approval_token: approvalToken,
    status: 'pending',
    type: record.type,
    summary: record.summary,
    payload: record.payload,
    expires_at: record.expires_at,
  }
}

async function readPending(env, id) {
  if (!env.KV) return null
  const raw = await env.KV.get(actionKey(id))
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
}

async function approve(env, body) {
  const id = clean(body?.id, 80)
  const token = clean(body?.approval_token, 120)
  if (!id || !token) throw new Error('Action ID and approval token are required')

  const action = await readPending(env, id)
  if (!action || hasExpired(action)) throw new Error('Owner action expired or was not found')
  if (action.status !== 'pending') throw new Error('Owner action is no longer pending')
  if (action.approval_token !== token) throw new Error('Approval token does not match')

  await claimExecution(env, action)
  action.status = 'executing'
  action.approval_token = null

  let result
  try {
    result = await execute(env, action)
  } catch {
    // A timeout or interrupted response is not proof that the provider did
    // nothing. Keep the claim and never automatically retry an external write.
    await failExecution(env, action).catch(() => {})
    action.status = 'unconfirmed'
    action.failed_at = new Date().toISOString()
    action.error = 'Provider outcome could not be confirmed. Check the provider before preparing another action.'
    await mirrorAction(env, action)
    return publicRecord(action)
  }

  try {
    await finishExecution(env, action, result)
  } catch {
    // The provider may have accepted the action, so preserve the D1 claim.
    action.status = 'unconfirmed'
    action.error = 'Provider responded, but the completion record could not be saved. Check the provider before preparing another action.'
    await mirrorAction(env, action)
    return publicRecord(action)
  }
  action.status = 'completed'
  action.completed_at = new Date().toISOString()
  action.result = result
  await mirrorAction(env, action)
  return publicRecord(action)
}

async function cancel(env, body) {
  const id = clean(body?.id, 80)
  if (!ACTION_ID.test(id)) throw new Error('A valid action ID is required')
  const existing = await readExecution(env, id)
  if (existing) return { id, status: executionStatus(existing) }
  const action = await readPending(env, id).catch(() => null)

  // Cancellation and approval race on the same D1 primary key. The existing
  // schema permits failed rows; the explicit marker denotes cancellation,
  // not a failed provider call. No migration or destructive rewrite needed.
  const result = await env.DB.prepare(`
    INSERT INTO owner_action_executions (id, action_type, status, failed_at, error)
    VALUES (?, ?, 'failed', CURRENT_TIMESTAMP, ?)
    ON CONFLICT(id) DO NOTHING
  `).bind(id, action?.type || 'unknown', CANCELLED_MARKER).run()
  if (Number(result?.meta?.changes || 0) !== 1) {
    const current = await readExecution(env, id)
    if (!current) throw new Error('Cancellation could not be verified')
    return { id, status: executionStatus(current) }
  }

  // The exact ID itself is enough to block a later stale KV read, even
  // if the pending record is not visible from this location yet.
  if (action) {
    action.status = 'cancelled'
    action.approval_token = null
    action.cancelled_at = new Date().toISOString()
    await mirrorAction(env, action)
  }
  return { id, status: 'cancelled' }
}

async function readStatus(env, id) {
  const ledger = await readExecution(env, id)
  const action = await readPending(env, id).catch(() => null)
  if (!ledger) return action?.status === 'pending' && !hasExpired(action) ? publicRecord(action) : null
  const status = executionStatus(ledger)
  const record = publicRecord(action) || { id, type: ledger.action_type }
  // Never report stale KV as pending after a D1 decision, or echo an
  // approval token. Terminal provider state comes from the durable ledger.
  return {
    ...record,
    status,
    ...(status === 'completed' ? {
      completed_at: ledger.completed_at,
      result: { provider: ledger.provider, ...(ledger.provider === 'telegram' ? { message_id: ledger.provider_reference } : { email_id: ledger.provider_reference }) },
      error: undefined,
    } : {}),
    ...(status === 'cancelled' ? { cancelled_at: ledger.failed_at, error: undefined } : {}),
    ...(status === 'unconfirmed' ? { error: 'Provider outcome could not be confirmed. Check the provider before preparing another action.' } : {}),
  }
}

function publicRecord(action) {
  if (!action) return null
  return {
    id: action.id,
    status: action.status,
    type: action.type,
    summary: action.summary,
    payload: action.payload,
    created_at: action.created_at,
    expires_at: action.expires_at,
    completed_at: action.completed_at,
    failed_at: action.failed_at,
    cancelled_at: action.cancelled_at,
    result: action.result,
    error: action.error,
  }
}

export async function handleOwnerActions(request, env) {
  if (!authorized(request, env)) return json({ error: 'Unauthorized' }, 401)
  const url = new URL(request.url)

  try {
    if (url.pathname.endsWith('/prepare') && request.method === 'POST') {
      const body = await request.json().catch(() => ({}))
      return json({ ok: true, action: await prepare(env, body) }, 201)
    }

    if (url.pathname.endsWith('/approve') && request.method === 'POST') {
      const body = await request.json().catch(() => ({}))
      return json({ ok: true, action: await approve(env, body) })
    }

    if (url.pathname.endsWith('/cancel') && request.method === 'POST') {
      const body = await request.json().catch(() => ({}))
      return json({ ok: true, action: await cancel(env, body) })
    }

    if (url.pathname.endsWith('/status') && request.method === 'GET') {
      const id = clean(url.searchParams.get('id'), 80)
      if (!id) return json({ error: 'id is required' }, 400)
      const action = await readStatus(env, id)
      return action ? json({ ok: true, action }) : json({ error: 'Not found' }, 404)
    }

    return json({ error: 'Not found' }, 404)
  } catch (error) {
    console.error('[owner-action]', clean(error?.message, 300))
    return json({ error: clean(error?.message, 300) || 'Owner action failed' }, 400)
  }
}
