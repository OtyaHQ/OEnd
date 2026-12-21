import test from 'node:test'
import assert from 'node:assert/strict'
import { handleOwnerActions } from '../src/owner-actions.mjs'
import { MemoryD1 } from './memory-d1.mjs'

class MemoryKv {
  constructor(){ this.rows = new Map() }
  async get(key){ return this.rows.get(key) ?? null }
  async put(key,value){ this.rows.set(key,value) }
}

const authHeaders = {
  'Content-Type': 'application/json',
  'X-OTYA-Internal-Secret': 'owner-secret',
}

function request(path, body) {
  return new Request(`https://internal.example${path}`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(body),
  })
}

test('owner actions reject requests without the private internal secret', async () => {
  const response = await handleOwnerActions(
    new Request('https://internal.example/api/admin/ai/actions/status?id=x'),
    { INTERNAL_SECRET: 'owner-secret', KV: new MemoryKv(), DB: new MemoryD1() },
  )
  assert.equal(response.status, 401)
})

test('Telegram writes require prepare then exact approval and go through Otya core exactly once', async () => {
  const originalFetch = globalThis.fetch
  let externalWrites = 0
  globalThis.fetch = async (url, init) => {
    externalWrites += 1
    assert.equal(String(url), 'https://otya.site/api/admin/telegram/test')
    const headers = new Headers(init.headers)
    assert.equal(headers.get('X-OTYA-Internal-Secret'), 'owner-secret')
    assert.equal(headers.get('X-OTYA-Admin-Action'), 'telegram')
    const body = JSON.parse(init.body)
    assert.equal(body.destination, 'channel')
    assert.equal(body.text, 'New OTYA build is still being tested.')
    return new Response(JSON.stringify({ ok: true, message_id: 42 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    const env = {
      INTERNAL_SECRET: 'owner-secret',
      KV: new MemoryKv(),
      DB: new MemoryD1(),
      TELEGRAM_CHANNEL_URL: 'https://t.me/otyaplayer',
    }

    const preparedResponse = await handleOwnerActions(
      request('/api/admin/ai/actions/prepare', {
        type: 'telegram_post',
        payload: { text: 'New OTYA build is still being tested.' },
      }),
      env,
    )
    assert.equal(preparedResponse.status, 201)
    const prepared = await preparedResponse.json()
    assert.equal(prepared.action.status, 'pending')
    assert.equal(externalWrites, 0, 'prepare must never perform the external write')

    const badApproval = await handleOwnerActions(
      request('/api/admin/ai/actions/approve', {
        id: prepared.action.id,
        approval_token: 'wrong-token',
      }),
      env,
    )
    assert.equal(badApproval.status, 400)
    assert.equal(externalWrites, 0)

    const approvedResponse = await handleOwnerActions(
      request('/api/admin/ai/actions/approve', {
        id: prepared.action.id,
        approval_token: prepared.action.approval_token,
      }),
      env,
    )
    assert.equal(approvedResponse.status, 200)
    const approved = await approvedResponse.json()
    assert.equal(approved.action.status, 'completed')
    assert.equal(approved.action.result.message_id, 42)
    assert.equal(externalWrites, 1)

    const duplicate = await handleOwnerActions(
      request('/api/admin/ai/actions/approve', {
        id: prepared.action.id,
        approval_token: prepared.action.approval_token,
      }),
      env,
    )
    assert.equal(duplicate.status, 400)
    assert.equal(externalWrites, 1, 'a repeated approval must never repeat the external write')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('owner email action delegates delivery to OID with a fixed internal recipient policy', async () => {
  let oidRequest = null
  const env = {
    INTERNAL_SECRET: 'owner-secret',
    OTYA_O_MAIL_SERVICE_TOKEN: 'o-mail-service-token-'.padEnd(40, 'x'),
    AUTH: {
      async fetch(request) {
        oidRequest = request
        assert.equal(new URL(request.url).pathname, '/internal/notifications/o/ops-report')
        assert.equal(request.headers.get('X-OTYA-Service'), 'o')
        assert.equal(request.headers.get('X-OTYA-Service-Token'), env.OTYA_O_MAIL_SERVICE_TOKEN)
        return new Response(JSON.stringify({ accepted: true, emailId: 'email-1' }), {
          status: 202,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    },
    KV: new MemoryKv(),
    DB: new MemoryD1(),
    ADMIN_REPORT_EMAIL: 'owner@example.com',
  }
  const prepared = await (await handleOwnerActions(
    request('/api/admin/ai/actions/prepare', {
      type: 'owner_email',
      payload: {
        subject: 'OTYA owner brief',
        text: 'Everything is healthy.',
        to: 'attacker@example.com',
      },
    }),
    env,
  )).json()

  const approved = await handleOwnerActions(
    request('/api/admin/ai/actions/approve', {
      id: prepared.action.id,
      approval_token: prepared.action.approval_token,
    }),
    env,
  )
  assert.equal(approved.status, 200)
  assert.equal(approved.headers.get('cache-control'), 'no-store')
  assert.ok(oidRequest)
  const body = await oidRequest.clone().json()
  assert.equal(body.subject, 'OTYA owner brief')
  assert.equal(body.text, 'Everything is healthy.')
  assert.equal(body.idempotencyKey, `o/owner-action/${prepared.action.id}`)
  assert.equal(Object.hasOwn(body, 'to'), false, 'caller-supplied arbitrary recipients must never reach OID')
  assert.equal(approved.headers.get('content-type')?.includes('application/json'), true)
  const result = await approved.json()
  assert.equal(result.action.result.email_id, 'email-1')
})

test('support reply preparation exposes exact text but performs no send', async () => {
  const env = {
    INTERNAL_SECRET: 'owner-secret',
    KV: new MemoryKv(),
    DB: new MemoryD1(),
  }
  const exactReply = 'Thanks for reporting this. I have recorded the details and will follow up when we have verified the fix.'
  const response = await handleOwnerActions(
    request('/api/admin/ai/actions/prepare', {
      type: 'support_reply',
      payload: {
        email_id: 'gmail-message-1',
        recipient: 'customer@example.com',
        subject: 'Playback issue',
        reply: exactReply,
        risk: 'medium',
      },
    }),
    env,
  )
  assert.equal(response.status, 201)
  const prepared = await response.json()
  assert.equal(prepared.action.status, 'pending')
  assert.equal(prepared.action.type, 'support_reply')
  assert.equal(prepared.action.payload.reply, exactReply)
  assert.equal(prepared.action.payload.text, exactReply)
  assert.equal(prepared.action.payload.recipient, 'customer@example.com')
})

async function prepareTelegram(env, text = 'Reviewed announcement') {
  const response = await handleOwnerActions(request('/api/admin/ai/actions/prepare', {
    type: 'telegram_post', payload: { text },
  }), env)
  assert.equal(response.status, 201)
  return (await response.json()).action
}
const approveAction = (env, action) => handleOwnerActions(request('/api/admin/ai/actions/approve', {
  id: action.id, approval_token: action.approval_token,
}), env)
const cancelAction = (env, action) => handleOwnerActions(request('/api/admin/ai/actions/cancel', {
  id: action.id,
}), env)
const readAction = async (env, id) => (await (await handleOwnerActions(
  new Request(`https://internal.example/api/admin/ai/actions/status?id=${id}`, { headers: authHeaders }), env,
)).json()).action

test('D1 cancellation remains authoritative even when a stale KV replica still shows pending', async () => {
  const env = { INTERNAL_SECRET: 'owner-secret', DB: new MemoryD1(), KV: new MemoryKv() }
  const action = await prepareTelegram(env)
  const key = `owner-action:${action.id}`
  const stale = await env.KV.get(key)
  assert.equal((await (await cancelAction(env, action)).json()).action.status, 'cancelled')
  await env.KV.put(key, stale)
  assert.equal((await approveAction(env, action)).status, 400)
  assert.equal((await readAction(env, action.id)).status, 'cancelled')
  assert.equal(Object.hasOwn(await readAction(env, action.id), 'approval_token'), false)
})

test('cancellation creates a durable decision when the pending KV replica has not caught up', async () => {
  const env = { INTERNAL_SECRET: 'owner-secret', DB: new MemoryD1(), KV: new MemoryKv() }
  const action = await prepareTelegram(env)
  const key = `owner-action:${action.id}`
  const stale = await env.KV.get(key)
  env.KV.rows.delete(key)
  assert.equal((await (await cancelAction(env, action)).json()).action.status, 'cancelled')
  await env.KV.put(key, stale)
  assert.equal((await approveAction(env, action)).status, 400)
})

test('a cancellation during execution never falsely reports that the action was cancelled', async () => {
  const originalFetch = globalThis.fetch
  const env = { INTERNAL_SECRET: 'owner-secret', DB: new MemoryD1(), KV: new MemoryKv() }
  const action = await prepareTelegram(env)
  let started
  let finish
  const startedPromise = new Promise(resolve => { started = resolve })
  const providerWait = new Promise(resolve => { finish = resolve })
  globalThis.fetch = async () => { started(); await providerWait; return Response.json({ok:true,message_id:12}) }
  try {
    const approving = approveAction(env, action)
    await startedPromise
    assert.equal((await (await cancelAction(env, action)).json()).action.status, 'executing')
    finish()
    assert.equal((await (await approving).json()).action.status, 'completed')
    assert.equal((await (await cancelAction(env, action)).json()).action.status, 'completed')
  } finally { finish(); globalThis.fetch = originalFetch }
})

test('expired cached approvals cannot execute even when the KV TTL has not removed them', async () => {
  const env = { INTERNAL_SECRET: 'owner-secret', DB: new MemoryD1(), KV: new MemoryKv() }
  const action = await prepareTelegram(env)
  const key = `owner-action:${action.id}`
  const cached = JSON.parse(await env.KV.get(key))
  cached.expires_at = new Date(Date.now() - 1).toISOString()
  await env.KV.put(key, JSON.stringify(cached))
  assert.equal((await approveAction(env, action)).status, 400)
  assert.equal(env.DB.rows.size, 0)
})

test('provider acceptance wins over a presentation-cache outage; repeat approval never sends again', async () => {
  const originalFetch = globalThis.fetch
  let sends = 0
  const env = { INTERNAL_SECRET: 'owner-secret', DB: new MemoryD1(), KV: new MemoryKv() }
  const action = await prepareTelegram(env)
  env.KV.put = async () => { throw new Error('KV unavailable') }
  globalThis.fetch = async () => { sends++; return Response.json({ok:true,message_id:53}) }
  try {
    assert.equal((await (await approveAction(env, action)).json()).action.status, 'completed')
    assert.equal((await readAction(env, action.id)).status, 'completed')
    assert.equal((await approveAction(env, action)).status, 400)
    assert.equal(sends, 1)
  } finally { globalThis.fetch = originalFetch }
})

test('ambiguous provider outcome is not reported as success or retried', async () => {
  const originalFetch = globalThis.fetch
  const env = { INTERNAL_SECRET: 'owner-secret', DB: new MemoryD1(), KV: new MemoryKv() }
  const action = await prepareTelegram(env)
  let sends = 0
  globalThis.fetch = async () => { sends++; throw new Error('network connection lost after send') }
  try {
    const record = (await (await approveAction(env, action)).json()).action
    assert.equal(record.status, 'unconfirmed')
    assert.match(record.error, /Check the provider/)
    assert.equal((await readAction(env, action.id)).status, 'unconfirmed')
    assert.equal((await approveAction(env, action)).status, 400)
    assert.equal(sends, 1)
  } finally { globalThis.fetch = originalFetch }
})
