const OID_TIMEOUT_MS = 8000

const json = async response => response.json().catch(() => null)

export async function resolveOtyaMailToken(env) {
  const value = env.OTYA_O_MAIL_SERVICE_TOKEN
  if (typeof value === 'string') return value
  if (!value || typeof value.get !== 'function') return ''
  try {
    const token = await value.get()
    return typeof token === 'string' ? token : ''
  } catch {
    return ''
  }
}

async function callOidMail(env, path, payload) {
  if (!env.AUTH?.fetch) throw new Error('OID email service is unavailable')
  const serviceToken = await resolveOtyaMailToken(env)
  if (serviceToken.length < 32) throw new Error('OTYA_O_MAIL_SERVICE_TOKEN is not configured on O')
  const response = await env.AUTH.fetch(new Request(`https://oid${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-OTYA-Service': 'o',
      'X-OTYA-Service-Token': serviceToken,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(OID_TIMEOUT_MS),
  }))
  const result = await json(response)
  if (!response.ok || result?.accepted !== true || typeof result.emailId !== 'string' || !result.emailId) {
    throw new Error('OID email service did not confirm acceptance (HTTP ' + response.status + ')')
  }
  return result
}

export async function sendOtyaOwnerReport(env, { subject, text, idempotencyKey }) {
  if (typeof idempotencyKey !== 'string' || !/^[a-zA-Z0-9._:/-]{1,256}$/.test(idempotencyKey)) {
    throw new Error('A valid owner-email idempotency key is required')
  }
  return callOidMail(env, '/internal/notifications/o/ops-report', {
    subject: String(subject ?? '').trim().slice(0, 180),
    text: String(text ?? '').trim().slice(0, 28 * 1024),
    idempotencyKey,
  })
}

export async function sendOtyaSupportReply(env, { to, subject, text, messageId, idempotencyKey }) {
  if (typeof idempotencyKey !== 'string' || !/^[a-zA-Z0-9._:/-]{1,256}$/.test(idempotencyKey)) {
    throw new Error('A valid support-reply idempotency key is required')
  }
  if (typeof messageId !== 'string' || !/^<[^<>\\s\\r\\n]{1,480}>$/.test(messageId)) {
    throw new Error('A valid original message ID is required')
  }
  return callOidMail(env, '/internal/notifications/o/support-reply', {
    to: String(to ?? '').trim().toLowerCase(),
    subject: String(subject ?? '').trim().slice(0, 180),
    text: String(text ?? '').trim().slice(0, 8 * 1024),
    messageId,
    idempotencyKey,
  })
}
