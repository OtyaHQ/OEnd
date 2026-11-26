import { sendResendEmail } from './resend'
import type { D1Database } from './db'
import { buildMarketingUnsubscribeUrl } from './marketing-unsubscribe'

type SecretBinding = string | { get(): Promise<string> }
interface ProductUpdateEnv {
  AUTH_DB?: D1Database
  AUTH_JWT_SECRET?: string
  RESEND_API_KEY?: string
  PRODUCT_UPDATE_SERVICE_TOKEN?: SecretBinding
  PRODUCT_UPDATE_EMAIL_ENABLED?: string
}
interface Campaign {
  id: string
  title: string
  message: string
  cta_url: string
  cta_label: string
  cursor_user_id: string | null
  created_at: string
}
interface Delivery {
  campaign_id: string
  user_id: string
  status: string
  attempts: number
}

const OMY_RELEASE_PATH = '/internal/notifications/omy/release'
const OMY_DOWNLOAD_URL = 'https://otya.site/download/omy-play'
const MAX_ATTEMPTS = 3
const PAGE_SIZE = 25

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
    ? value.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/[ \t\r\n]+/g, ' ').trim().slice(0, max)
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

async function matchesServiceToken(provided: string, expected: string): Promise<boolean> {
  if (provided.length < 32 || expected.length < 32 || provided.length > 512 || expected.length > 512) return false
  const encoder = new TextEncoder()
  const [left, right] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  const a = new Uint8Array(left)
  const b = new Uint8Array(right)
  let difference = 0
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index]
  return difference === 0
}

async function readObject(request: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  let raw = ''
  try { raw = await request.text() } catch { return null }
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

export async function handleOmyReleaseUpdate(
  request: Request,
  env: ProductUpdateEnv,
): Promise<Response | null> {
  if (new URL(request.url).pathname !== OMY_RELEASE_PATH) return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const expected = await resolveSecret(env.PRODUCT_UPDATE_SERVICE_TOKEN)
  if (request.headers.get('x-otya-service') !== 'oend'
    || !(await matchesServiceToken(request.headers.get('x-otya-service-token') || '', expected))) {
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
    const result = await env.AUTH_DB.prepare(`
      INSERT OR IGNORE INTO product_update_campaigns
        (id,event_key,product_code,title,message,cta_url,cta_label,status,created_at,updated_at)
      VALUES (?,?,'OMY_PLAY',?,?,?,'Download Omy Play','QUEUED',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
    `).bind(id, eventKey, title, message, OMY_DOWNLOAD_URL).run()
    const created = Number(result.meta?.changes ?? 0) === 1
    const campaign = created ? { id } : await env.AUTH_DB.prepare(
      'SELECT id FROM product_update_campaigns WHERE event_key = ? LIMIT 1',
    ).bind(eventKey).first<{ id: string }>()
    if (!campaign?.id) return json({ error: 'Release notification could not be queued' }, 503)
    return json({ accepted: true, queued: true, duplicate: !created, campaignId: campaign.id }, 202)
  } catch (error) {
    console.error('[auth/product-updates] release intake failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Release notification queue unavailable' }, 503)
  }
}

function campaignExpiry(campaign: Campaign): number {
  const raw = campaign.created_at.includes('T')
    ? campaign.created_at
    : campaign.created_at.replace(' ', 'T') + 'Z'
  const created = Date.parse(raw)
  if (!Number.isFinite(created)) throw new Error('Campaign creation timestamp is invalid')
  return Math.floor(created / 1000) + 365 * 24 * 60 * 60
}

async function markSkipped(db: D1Database, campaignId: string, userId: string): Promise<void> {
  await db.prepare(`
    UPDATE product_update_deliveries
    SET status='SKIPPED',available_at=CURRENT_TIMESTAMP,lease_until=NULL,last_error='consent_or_suppression_gate',updated_at=CURRENT_TIMESTAMP
    WHERE campaign_id=? AND user_id=? AND status='PROCESSING'
  `).bind(campaignId, userId).run()
}

async function processDelivery(
  env: ProductUpdateEnv,
  campaign: Campaign,
  item: Delivery,
): Promise<void> {
  const claimed = await env.AUTH_DB!.prepare(`
    UPDATE product_update_deliveries
    SET status='PROCESSING',attempts=attempts+1,available_at=datetime('now','+10 minutes'),lease_until=datetime('now','+10 minutes'),updated_at=CURRENT_TIMESTAMP
    WHERE campaign_id=? AND user_id=? AND status=? AND attempts=? AND available_at<=CURRENT_TIMESTAMP
  `).bind(campaign.id, item.user_id, item.status, item.attempts).run()
  if (Number(claimed.meta?.changes ?? 0) !== 1) return

  const recipient = await env.AUTH_DB!.prepare(`
    SELECT u.email,u.name,u.is_verified,c.marketing_consent,s.user_id AS suppressed
    FROM users u
    JOIN user_consents c ON c.user_id=u.id
    LEFT JOIN marketing_suppressions s ON s.user_id=u.id
    WHERE u.id=? LIMIT 1
  `).bind(item.user_id).first<{
    email?: string | null
    name?: string | null
    is_verified?: number
    marketing_consent?: number
    suppressed?: string | null
  }>()

  const email = typeof recipient?.email === 'string' ? recipient.email.trim().toLowerCase() : ''
  if (!recipient
    || Number(recipient.is_verified ?? 0) !== 1
    || Number(recipient.marketing_consent ?? 0) !== 1
    || recipient.suppressed
    || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    await markSkipped(env.AUTH_DB!, campaign.id, item.user_id)
    return
  }

  try {
    const expires = campaignExpiry(campaign)
    const unsubscribeUrl = await buildMarketingUnsubscribeUrl(
      env.AUTH_JWT_SECRET!,
      item.user_id,
      campaign.id,
      expires,
    )
    const firstName = cleanText(recipient.name, 100).split(' ')[0] || 'there'
    const emailId = await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya <noreply@otya.site>',
      to: [email],
      replyTo: 'support@otya.site',
      subject: campaign.title,
      text: [
        'Hi ' + firstName + ',',
        '',
        campaign.title,
        '',
        campaign.message,
        '',
        campaign.cta_label + ': ' + campaign.cta_url,
        '',
        'You receive these optional Otya product updates because you enabled them in your account preferences.',
        'Manage preferences: https://space.otya.site/account/settings',
        'Manage or stop Otya product update emails: https://space.otya.site/account/settings',
        '',
        '— The Otya Team',
      ].join('\n'),
      headers: {
        'List-Unsubscribe': '<' + unsubscribeUrl + '>',
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      idempotencyKey: 'otya-product-update/' + campaign.id + '/' + item.user_id,
      tags: [
        { name: 'product', value: 'omy-play' },
        { name: 'kind', value: 'release-update' },
      ],
    })
    await env.AUTH_DB!.prepare(`
      UPDATE product_update_deliveries
      SET status='SENT',email_id=?,sent_at=CURRENT_TIMESTAMP,lease_until=NULL,last_error=NULL,updated_at=CURRENT_TIMESTAMP
      WHERE campaign_id=? AND user_id=? AND status='PROCESSING'
    `).bind(emailId, campaign.id, item.user_id).run()
  } catch (error) {
    const attempts = Number(item.attempts || 0) + 1
    const nextStatus = attempts >= MAX_ATTEMPTS ? 'DEAD' : 'FAILED'
    const delayMinutes = attempts === 1 ? 5 : 30
    await env.AUTH_DB!.prepare(`
      UPDATE product_update_deliveries
      SET status=?,available_at=datetime('now',?),lease_until=NULL,last_error=?,updated_at=CURRENT_TIMESTAMP
      WHERE campaign_id=? AND user_id=? AND status='PROCESSING'
    `).bind(
      nextStatus,
      '+' + delayMinutes + ' minutes',
      error instanceof Error ? error.name : 'UnknownError',
      campaign.id,
      item.user_id,
    ).run()
  }
}

export async function dispatchProductUpdateCampaigns(env: ProductUpdateEnv): Promise<void> {
  if (env.PRODUCT_UPDATE_EMAIL_ENABLED !== 'true'
    || !env.AUTH_DB
    || !env.RESEND_API_KEY
    || !env.AUTH_JWT_SECRET
    || env.AUTH_JWT_SECRET.length < 32) return

  try {
    const campaign = await env.AUTH_DB.prepare(`
      SELECT id,title,message,cta_url,cta_label,cursor_user_id,created_at
      FROM product_update_campaigns
      WHERE status='QUEUED'
      ORDER BY created_at ASC
      LIMIT 1
    `).first<Campaign>()
    if (!campaign) return

    const due = await env.AUTH_DB.prepare(`
      SELECT campaign_id,user_id,status,attempts
      FROM product_update_deliveries
      WHERE campaign_id=?
        AND status IN ('PENDING','FAILED','PROCESSING')
        AND attempts<?
        AND available_at<=CURRENT_TIMESTAMP
      ORDER BY created_at ASC
      LIMIT ?
    `).bind(campaign.id, MAX_ATTEMPTS, PAGE_SIZE).all<Delivery>()

    for (const item of due.results) await processDelivery(env, campaign, item)

    if (due.results.length < PAGE_SIZE) {
      const remainingSlots = PAGE_SIZE - due.results.length
      const newRecipients = await env.AUTH_DB.prepare(`
        SELECT u.id AS user_id
        FROM users u
        JOIN user_consents c ON c.user_id=u.id AND c.marketing_consent=1
        LEFT JOIN marketing_suppressions s ON s.user_id=u.id
        LEFT JOIN product_update_deliveries d ON d.campaign_id=? AND d.user_id=u.id
        WHERE u.is_verified=1
          AND u.email IS NOT NULL
          AND trim(u.email)<>''
          AND s.user_id IS NULL
          AND d.user_id IS NULL
          AND (? IS NULL OR u.id>?)
        ORDER BY u.id ASC
        LIMIT ?
      `).bind(campaign.id, campaign.cursor_user_id, campaign.cursor_user_id, remainingSlots).all<{ user_id: string }>()

      for (const row of newRecipients.results) {
        await env.AUTH_DB.prepare(`
          INSERT OR IGNORE INTO product_update_deliveries
            (campaign_id,user_id,status,attempts,available_at,created_at,updated_at)
          VALUES (?,?,'PENDING',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
        `).bind(campaign.id, row.user_id).run()
      }

      for (const row of newRecipients.results) {
        await processDelivery(env, campaign, {
          campaign_id: campaign.id,
          user_id: row.user_id,
          status: 'PENDING',
          attempts: 0,
        })
      }

      if (newRecipients.results.length > 0) {
        await env.AUTH_DB.prepare(
          'UPDATE product_update_campaigns SET cursor_user_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',
        ).bind(newRecipients.results[newRecipients.results.length - 1].user_id, campaign.id).run()
      }
    }

    const pending = await env.AUTH_DB.prepare(`
      SELECT COUNT(*) AS total
      FROM product_update_deliveries
      WHERE campaign_id=?
        AND status IN ('PENDING','FAILED','PROCESSING')
        AND attempts<?
    `).bind(campaign.id, MAX_ATTEMPTS).first<{ total?: number }>()

    const hasMoreRecipients = await env.AUTH_DB.prepare(`
      SELECT 1 AS found
      FROM users u
      JOIN user_consents c ON c.user_id=u.id AND c.marketing_consent=1
      LEFT JOIN marketing_suppressions s ON s.user_id=u.id
      LEFT JOIN product_update_deliveries d ON d.campaign_id=? AND d.user_id=u.id
      WHERE u.is_verified=1
        AND u.email IS NOT NULL
        AND trim(u.email)<>''
        AND s.user_id IS NULL
        AND d.user_id IS NULL
        AND (? IS NULL OR u.id>?)
      LIMIT 1
    `).bind(campaign.id, campaign.cursor_user_id, campaign.cursor_user_id).first()

    if (!hasMoreRecipients && Number(pending?.total ?? 0) === 0) {
      const dead = await env.AUTH_DB.prepare(
        "SELECT COUNT(*) AS total FROM product_update_deliveries WHERE campaign_id=? AND status='DEAD'",
      ).bind(campaign.id).first<{ total?: number }>()
      await env.AUTH_DB.prepare(`
        UPDATE product_update_campaigns
        SET status=?,completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND status='QUEUED'
      `).bind(Number(dead?.total ?? 0) > 0 ? 'PARTIAL' : 'SENT', campaign.id).run()
    }
  } catch (error) {
    console.error('[auth/product-updates] dispatcher deferred:', error instanceof Error ? error.name : 'UnknownError')
  }
}
