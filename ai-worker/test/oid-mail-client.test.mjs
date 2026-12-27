import test from 'node:test'
import assert from 'node:assert/strict'
import { hasSourceOrigin } from '../../test/support/source-urls.mjs'
import { readFileSync } from 'node:fs'
import { sendOtyaOwnerReport, sendOtyaSupportReply } from '../src/oid-mail-client.mjs'

const TOKEN = 'otya-mail-service-token-'.padEnd(48, 'x')

function mockEnv(handler) {
  const calls = []
  return {
    calls,
    env: {
      OTYA_O_MAIL_SERVICE_TOKEN: TOKEN,
      AUTH: {
        async fetch(request) {
          calls.push(request)
          return handler(request)
        },
      },
    },
  }
}

test('owner mail uses OID service binding and stable idempotency without a Resend key', async () => {
  const { env, calls } = mockEnv(async request => {
    assert.equal(new URL(request.url).pathname, '/internal/notifications/o/ops-report')
    assert.equal(request.method, 'POST')
    assert.equal(request.headers.get('X-OTYA-Service'), 'o')
    assert.equal(request.headers.get('X-OTYA-Service-Token'), TOKEN)
    return Response.json({ accepted: true, emailId: 'resend-accepted-1' }, { status: 202 })
  })

  const result = await sendOtyaOwnerReport(env, {
    subject: 'Otya daily report',
    text: 'All expected checks completed.',
    idempotencyKey: 'o/daily-operations/2026-11-22',
  })
  assert.equal(result.emailId, 'resend-accepted-1')
  assert.equal(calls.length, 1)
  const body = await calls[0].clone().json()
  assert.equal(body.idempotencyKey, 'o/daily-operations/2026-11-22')
  assert.equal(body.to, undefined)
})

test('owner mail rejects a missing service binding or weak service token', async () => {
  await assert.rejects(
    sendOtyaOwnerReport({}, { subject: 'Report', text: 'Text', idempotencyKey: 'o/test/1' }),
    /OID email service is unavailable/,
  )
  await assert.rejects(
    sendOtyaOwnerReport({
      AUTH: { fetch: async () => { throw new Error('must not call') } },
      OTYA_O_MAIL_SERVICE_TOKEN: 'short',
    }, { subject: 'Report', text: 'Text', idempotencyKey: 'o/test/2' }),
    /not configured on O/,
  )
})

test('support reply requires a valid Message-ID and uses the restricted OID route', async () => {
  let callCount = 0
  const { env, calls } = mockEnv(async request => {
    callCount += 1
    assert.equal(new URL(request.url).pathname, '/internal/notifications/o/support-reply')
    const body = await request.clone().json()
    assert.equal(body.to, 'customer@example.com')
    assert.equal(body.messageId, '<message-123@example.com>')
    assert.equal(body.idempotencyKey, 'o/support-reply/action-123')
    return Response.json({ accepted: true, emailId: 'resend-support-1', to: body.to }, { status: 202 })
  })

  await assert.rejects(
    sendOtyaSupportReply(env, {
      to: 'customer@example.com',
      subject: 'Re: Support request',
      text: 'Verified reply.',
      messageId: 'message-id-without-brackets',
      idempotencyKey: 'o/support-reply/action-123',
    }),
    /valid original message ID/,
  )
  assert.equal(callCount, 0)

  const result = await sendOtyaSupportReply(env, {
    to: 'customer@example.com',
    subject: 'Re: Support request',
    text: 'Verified reply.',
    messageId: '<message-123@example.com>',
    idempotencyKey: 'o/support-reply/action-123',
  })
  assert.equal(result.emailId, 'resend-support-1')
  assert.equal(calls.length, 1)
})

test('O worker email operations have no direct Resend credentials or HTTP endpoint', () => {
  const ownerActions = readFileSync(new URL('../src/owner-actions.mjs', import.meta.url), 'utf8')
  const supportEmail = readFileSync(new URL('../src/support-email.mjs', import.meta.url), 'utf8')
  const mailClient = readFileSync(new URL('../src/oid-mail-client.mjs', import.meta.url), 'utf8')
  const gmailConnector = readFileSync(new URL('../src/gmail-connector.mjs', import.meta.url), 'utf8')
  assert.equal(ownerActions.includes('RESEND_API_KEY'), false)
  assert.equal(hasSourceOrigin(ownerActions, 'https://api.resend.com'), false)
  assert.equal(supportEmail.includes('RESEND_API_KEY'), false)
  assert.equal(hasSourceOrigin(supportEmail, 'https://api.resend.com'), false)
  assert.equal(gmailConnector.includes('RESEND_API_KEY'), false)
  assert.ok(gmailConnector.includes('resolveOtyaMailToken'))
  assert.ok(mailClient.includes('env.AUTH.fetch'))
})
