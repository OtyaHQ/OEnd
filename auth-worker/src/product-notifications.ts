import { sendResendEmail } from './resend'

type SecretBinding = string | { get(): Promise<string> }
interface Statement {
  bind(...values: unknown[]): Statement
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  run(): Promise<{ meta?: { changes?: number } }>
}
interface Database { prepare(sql: string): Statement }
interface ProductNotificationEnv {
  AUTH_DB?: Database
  RESEND_API_KEY?: string
  PRODUCT_UPDATE_SERVICE_TOKEN?: SecretBinding
  OPOINT_INVITE_SERVICE_TOKEN?: SecretBinding
}
interface OmyCampaign {
  id: string
  title: string
  message: string
  cta_url: string
  cta_label: string
  cursor_user_id: string | null
}
interface Recipient {
  user_id: string
  email: string
  name: string | null
  attempts?: number
}

const OMY_RELEASE_PATH = '/internal/notifications/omy/release'
const OPOINT_ACCOUNT_EVENT_PATH = '/internal/notifications/opoint/account-event'
const OMY_DOWNLOAD_URL = 'https://otya.site/download/omy-play'
const OPOINT_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'AGENT', 'ACCOUNTANT', 'AUDITOR'])
const OPOINT_EVENTS = new Set([
  'INVITATION_ACCEPTED',
  'MEMBERSHIP_ACTIVATED',
  'MEMBERSHIP_SUSPENDED',
  'MEMBERSHIP_RESUMED',
  'MEMBERSHIP_REVOKED',
])

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
    : ''
}

async function resolveSecret(value: SecretBinding | undefined): Promise<string> {
  if (typeof value === 'string') return value
  if (!value || typeof value.get !== 'function') return ''
  try {
    const secret = await value.get()
    return typeof secret === 'string' ? secret : ''
  } catch {
    return ''
  }
}

async function constantTimeSecretMatch(provided: string, expected: string): Promise<boolean> {
  if (provided.length < 32 || expected.length < 32 || provided.length > 512 || expected.length > 512) return false
  const encoder = new TextEncoder()
  const values = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  const a = new Uint8Array(values[0])
  const b = new Uint8Array(values[1])
  let difference = 0
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index]
  return difference === 0
}

async function authorizedService(request: Request, service: string, binding: SecretBinding | undefined): Promise<boolean> {
  if (request.headers.get('x-otya-service') !== service) return false
  return constantTimeSecretMatch(
    request.headers.get('x-otya-service-token') || '',
    await resolveSecret(binding),
  )
}

async function readObject(request: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const raw = await request.text()
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return null
  try {
    const value = JSON.parse(raw)
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null
  } catch {
    return null
  }
}

export async function handleOmyReleaseUpdate(request: Request, env: ProductNotificationEnv): Promise<Response | null> {
  if (new URL(request.url).pathname !== OMY_RELEASE_PATH) return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!await authorizedService(request, 'oend', env.PRODUCT_UPDATE_SERVICE_TOKEN)) {
    return json({ error: 'Service not allowed' }, 403)
  }
  if (!env.AUTH_DB) return json({ error: 'Identity database unavailable' }, 503)

  const body = await readObject(request, 12 * 1024)
  if (!body) return json({ error: 'Invalid release payload' }, 400)
  const tag = cleanText(body.tag, 64)
  const version = cleanText(body.version, 32)
  const changelog = cleanText(body.changelog, 6000)
  if (!/^v\d+\.\d+\.\d+\+[1-9]\d*$/.test(tag) || !/^\d+\.\d+\.\d+$/.test(version)) {
    return json({ error: 'Invalid release version' }, 400)
  }
  if (tag.slice(1).split('+')[0] !== version) return json({ error: 'Release tag and version do not match' }, 400)

  const id = crypto.randomUUID()
  const eventKey = 'omy-play-release:' + tag
  const title = 'Omy Play ' + version + ' is available'
  const message = changelog || 'A new Omy Play update is available. Review the release notes and update when convenient.'
  try {
    const result = await env.AUTH_DB.prepare(
      "INSERT OR IGNORE INTO product_update_campaigns (id,event_key,product_code,title,message,cta_url,cta_label,status) VALUES (?,?,'OMY_PLAY',?,?,?,'Download Omy Play','QUEUED')",
    ).bind(id, eventKey, title, message, OMY_DOWNLOAD_URL).run()
    const created = Number(result.meta?.changes ?? 0) === 1
    const campaign = created ? { id } : await env.AUTH_DB.prepare(
      'SELECT id FROM product_update_campaigns WHERE event_key = ? LIMIT 1',
    ).bind(eventKey).first<{ id: string }>()
    if (!campaign?.id) return json({ error: 'Release notification could not be queued' }, 503)
    return json({ accepted: true, queued: true, duplicate: !created, campaignId: campaign.id }, 202)
  } catch (error) {
    console.error('[auth/product-email] release intake failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Release notification queue unavailable' }, 503)
  }
}

function opointEventCopy(eventType: string, role: string, status: string, companyName: string): string {
  const scope = companyName || 'your Opoint workspace'
  if (eventType === 'INVITATION_ACCEPTED') {
    return 'Your invitation to ' + scope + ' has been accepted. Your membership is still pending activation by a company owner or administrator. You will receive access after activation.'
  }
  if (eventType === 'MEMBERSHIP_ACTIVATED') {
    return 'Your membership in ' + scope + ' is now active. You can sign in with your Otya Account to access the operations assigned to you.'
  }
  if (eventType === 'MEMBERSHIP_SUSPENDED') {
    return 'Your membership in ' + scope + ' has been suspended. Access to company operations is paused. Contact the company owner or administrator if you need clarification.'
  }
  if (eventType === 'MEMBERSHIP_RESUMED') {
    return 'Your membership in ' + scope + ' has been reactivated. Previously suspended work assignments are not automatically restored; check with your administrator for current assignments.'
  }
  return 'Your membership in ' + scope + ' has been revoked. Access to company operations is no longer available. Current status: ' + status + '. Assigned role: ' + role + '.'
}

export async function handleOpointStaffAccountEvent(request: Request, env: ProductNotificationEnv): Promise<Response | null> {
  if (new URL(request.url).pathname !== OPOINT_ACCOUNT_EVENT_PATH) return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!await authorizedService(request, 'opoint', env.OPOINT_INVITE_SERVICE_TOKEN)) {
    return json({ error: 'Service not allowed' }, 403)
  }
  if (!env.AUTH_DB || !env.RESEND_API_KEY) return json({ error: 'Email service unavailable' }, 503)

  const body = await readObject(request, 4096)
  if (!body) return json({ error: 'Invalid account event' }, 400)
  const identitySubject = cleanText(body.identitySubject, 128)
  const eventKey = cleanText(body.eventKey, 160)
  const eventType = cleanText(body.eventType, 40)
  const role = cleanText(body.role, 24).toUpperCase()
  const status = cleanText(body.status, 24).toUpperCase()
  const companyName = cleanText(body.companyName, 120)
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(identitySubject)
    || !/^[A-Za-z0-9._:/-]{1,160}$/.test(eventKey)
    || !OPOINT_EVENTS.has(eventType)
    || !OPOINT_ROLES.has(role)) {
    return json({ error: 'Invalid account event fields' }, 400)
  }
  if (!['PENDING', 'ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status)) {
    return json({ error: 'Invalid account status' }, 400)
  }

  try {
    const recipient = await env.AUTH_DB.prepare(
      'SELECT email,name,is_verified FROM users WHERE id = ? LIMIT 1',
    ).bind(identitySubject).first<{ email?: string | null; name?: string | null; is_verified?: number }>()
    const email = typeof recipient?.email === 'string' ? recipient.email.trim().toLowerCase() : ''
    if (Number(recipient?.is_verified ?? 0) !== 1 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
      return json({ accepted: false, skipped: true, reason: 'verified_account_email_unavailable' }, 202)
    }
    const name = cleanText(recipient?.name, 100).split(' ')[0] || 'there'
    const emailId = await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya <noreply@otya.site>',
      to: [email],
      replyTo: 'support@otya.site',
      subject: 'Opoint service notice: membership update',
      text: [
        'Hi ' + name + ',',
        '',
        opointEventCopy(eventType, role, status, companyName),
        '',
        'Account role: ' + role + '.',
        'Membership status: ' + status + '.',
        '',
        'For help, contact your company administrator or Otya Support.',
        '— The Otya Team',
      ].join('\n'),
      idempotencyKey: 'opoint/account-event/' + eventKey,
      tags: [
        { name: 'product', value: 'opoint' },
        { name: 'kind', value: 'account-event' },
      ],
    })
    return json({ accepted: true, emailId }, 202)
  } catch (error) {
    console.error('[auth/product-email] Opoint account notice failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Account notice could not be delivered' }, 502)
  }
}

async function deliverProductUpdate(env: ProductNotificationEnv, campaign: OmyCampaign, recipient: Recipient): Promise<void> {
  const name = cleanText(recipient.name, 100).split(' ')[0] || 'there'
  try {
    const emailId = await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya <noreply@otya.site>',
      to: [recipient.email],
      replyTo: 'support@otya.site',
      subject: campaign.title,
      text: [
        'Hi ' + name + ',',
        '',
        campaign.title,
        '',
        campaign.message,
        '',
        'Get the update: ' + campaign.cta_url,
        '',
        'You receive Otya product updates because you enabled update emails in your account settings. You can turn them off at any time in your Otya Account.',
        '— The Otya Team',
      ].join('\n'),
      template: {
        id: 'otya-updates-1',
        variables: {
          FIRST_NAME: name,
          UPDATE_TITLE: campaign.title,
          MESSAGE: campaign.message,
          CTA_URL: campaign.cta_url,
          CTA_LABEL: campaign.cta_label,
        },
      },
      idempotencyKey: 'otya-product-update/' + campaign.id + '/' + recipient.user_id,
      tags: [
        { name: 'product', value: 'omy-play' },
        { name: 'kind', value: 'release-update' },
      ],
    })
    await env.AUTH_DB!.prepare(
      "UPDATE product_update_deliveries SET status='SENT',email_id=?,attempts=attempts+1,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND user_id=?",
    ).bind(emailId, campaign.id, recipient.user_id).run()
  } catch (error) {
    await env.AUTH_DB!.prepare(
      "UPDATE product_update_deliveries SET status=CASE WHEN attempts+1 >= 3 THEN 'DEAD' ELSE 'FAILED' END,attempts=attempts+1,last_error=?,updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND user_id=?",
    ).bind(error instanceof Error ? error.name : 'UnknownError', campaign.id, recipient.user_id).run()
  }
}

export async function dispatchProductUpdateCampaigns(env: ProductNotificationEnv): Promise<void> {
  if (!env.AUTH_DB || !env.RESEND_API_KEY) return
  try {
    const campaigns = await env.AUTH_DB.prepare(
      "SELECT id,title,message,cta_url,cta_label,cursor_user_id FROM product_update_campaigns WHERE status='QUEUED' ORDER BY created_at ASC LIMIT 1",
    ).all<OmyCampaign>()

    for (const campaign of campaigns.results) {
      await env.AUTH_DB.prepare(
        "UPDATE product_update_deliveries SET status='SKIPPED',updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND status IN ('PENDING','FAILED') AND NOT EXISTS (SELECT 1 FROM users u JOIN user_consents c ON c.user_id=u.id WHERE u.id=product_update_deliveries.user_id AND u.is_verified=1 AND u.email IS NOT NULL AND trim(u.email)<>'' AND c.marketing_consent=1)",
      ).bind(campaign.id).run()

      const retries = await env.AUTH_DB.prepare(
        "SELECT d.user_id,d.attempts,u.email,u.name FROM product_update_deliveries d JOIN users u ON u.id=d.user_id JOIN user_consents c ON c.user_id=u.id AND c.marketing_consent=1 WHERE d.campaign_id=? AND d.status IN ('PENDING','FAILED') AND d.attempts<3 AND u.is_verified=1 AND u.email IS NOT NULL AND trim(u.email)<>'' ORDER BY d.updated_at ASC LIMIT 25",
      ).bind(campaign.id).all<Recipient>()
      for (let index = 0; index < retries.results.length; index += 5) {
        await Promise.all(retries.results.slice(index, index + 5).map(row => deliverProductUpdate(env, campaign, row)))
      }

      let newRecipients: Recipient[] = []
      if (retries.results.length < 25) {
        const slots = 25 - retries.results.length
        const result = await env.AUTH_DB.prepare(
          "SELECT u.id AS user_id,u.email,u.name FROM users u JOIN user_consents c ON c.user_id=u.id AND c.marketing_consent=1 LEFT JOIN product_update_deliveries d ON d.campaign_id=? AND d.user_id=u.id WHERE u.is_verified=1 AND u.email IS NOT NULL AND trim(u.email)<>'' AND (? IS NULL OR u.id>?) AND d.user_id IS NULL ORDER BY u.id ASC LIMIT ?",
        ).bind(campaign.id, campaign.cursor_user_id, campaign.cursor_user_id, slots).all<Recipient>()
        newRecipients = result.results
        for (const row of newRecipients) {
          await env.AUTH_DB.prepare(
            "INSERT OR IGNORE INTO product_update_deliveries (campaign_id,user_id,status,attempts) VALUES (?,?,'PENDING',0)",
          ).bind(campaign.id, row.user_id).run()
        }
        for (let index = 0; index < newRecipients.length; index += 5) {
          await Promise.all(newRecipients.slice(index, index + 5).map(row => deliverProductUpdate(env, campaign, row)))
        }
        if (newRecipients.length > 0) {
          await env.AUTH_DB.prepare(
            'UPDATE product_update_campaigns SET cursor_user_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',
          ).bind(newRecipients[newRecipients.length - 1].user_id, campaign.id).run()
        }
      }

      const pending = await env.AUTH_DB.prepare(
        "SELECT COUNT(*) AS total FROM product_update_deliveries WHERE campaign_id=? AND status IN ('PENDING','FAILED') AND attempts<3",
      ).bind(campaign.id).first<{ total: number }>()
      const next = await env.AUTH_DB.prepare(
        "SELECT 1 AS found FROM users u JOIN user_consents c ON c.user_id=u.id AND c.marketing_consent=1 LEFT JOIN product_update_deliveries d ON d.campaign_id=? AND d.user_id=u.id WHERE u.is_verified=1 AND u.email IS NOT NULL AND trim(u.email)<>'' AND (? IS NULL OR u.id>?) AND d.user_id IS NULL LIMIT 1",
      ).bind(campaign.id, campaign.cursor_user_id, campaign.cursor_user_id).first()
      if (!next && Number(pending?.total ?? 0) === 0) {
        const dead = await env.AUTH_DB.prepare(
          "SELECT COUNT(*) AS total FROM product_update_deliveries WHERE campaign_id=? AND status='DEAD'",
        ).bind(campaign.id).first<{ total: number }>()
        await env.AUTH_DB.prepare(
          "UPDATE product_update_campaigns SET status=?,completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='QUEUED'",
        ).bind(Number(dead?.total ?? 0) > 0 ? 'PARTIAL' : 'SENT', campaign.id).run()
      }
    }
  } catch (error) {
    console.error('[auth/product-email] dispatcher deferred:', error instanceof Error ? error.name : 'UnknownError')
  }
}
