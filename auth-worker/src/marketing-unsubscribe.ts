import type { D1Database } from './db'

interface MarketingUnsubscribeEnv {
  AUTH_DB?: D1Database
  AUTH_JWT_SECRET?: string
}

const UNSUBSCRIBE_PATH = '/auth/marketing/unsubscribe'
const TOKEN_DOMAIN = 'otya-marketing-unsubscribe:v1'
const TOKEN_LIFETIME_SECONDS = 365 * 24 * 60 * 60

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

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return difference === 0
}

async function signature(secret: string, userId: string, campaignId: string, expires: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const data = [TOKEN_DOMAIN, userId, campaignId, String(expires)].join('\n')
  const value = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))
  return toHex(new Uint8Array(value))
}

export async function buildMarketingUnsubscribeUrl(
  secret: string,
  userId: string,
  campaignId: string,
  expires: number,
): Promise<string> {
  if (secret.length < 32 || !Number.isSafeInteger(expires)) throw new Error('Marketing unsubscribe signing is unavailable')
  const sig = await signature(secret, userId, campaignId, expires)
  const query = new URLSearchParams({ u: userId, c: campaignId, e: String(expires), s: sig })
  return 'https://api.otya.site/auth/marketing/unsubscribe?' + query.toString()
}

export async function handleMarketingUnsubscribe(
  request: Request,
  env: MarketingUnsubscribeEnv,
): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== UNSUBSCRIBE_PATH) return null
  if (request.method === 'GET') {
    const action = (url.pathname + url.search).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    return new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Otya email preferences</title><body><main><h1>Unsubscribe from Otya updates</h1><p>Confirm below to stop optional Omy Play product-update emails. Essential account and security messages are not affected.</p><form method="post" action="' + action + '"><input type="hidden" name="List-Unsubscribe" value="One-Click"><button type="submit">Unsubscribe</button></form></main></body></html>',
      { status: 200, headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      } },
    )
  }
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!env.AUTH_DB || !env.AUTH_JWT_SECRET || env.AUTH_JWT_SECRET.length < 32) {
    return json({ error: 'Unsubscribe service unavailable' }, 503)
  }

  let raw = ''
  try { raw = await request.text() } catch { return json({ error: 'Invalid one-click request' }, 400) }
  if (new TextEncoder().encode(raw).byteLength > 512) return json({ error: 'Payload too large' }, 413)
  const form = new URLSearchParams(raw)
  if (form.get('List-Unsubscribe') !== 'One-Click') {
    return json({ error: 'Invalid one-click request' }, 400)
  }

  const userId = url.searchParams.get('u') || ''
  const campaignId = url.searchParams.get('c') || ''
  const expiresRaw = url.searchParams.get('e') || ''
  const suppliedSignature = url.searchParams.get('s') || ''
  const expires = Number(expiresRaw)
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(userId)
    || !/^[A-Za-z0-9._:-]{1,128}$/.test(campaignId)
    || !/^[0-9]{10}$/.test(expiresRaw)
    || !/^[a-f0-9]{64}$/.test(suppliedSignature)
    || !Number.isSafeInteger(expires)) {
    return json({ error: 'Invalid unsubscribe token' }, 400)
  }
  const now = Math.floor(Date.now() / 1000)
  if (expires <= now || expires > now + TOKEN_LIFETIME_SECONDS + 60) {
    return json({ error: 'Unsubscribe token expired' }, 410)
  }

  const expected = await signature(env.AUTH_JWT_SECRET, userId, campaignId, expires)
  if (!safeEqual(suppliedSignature, expected)) return json({ error: 'Invalid unsubscribe token' }, 403)

  try {
    const campaign = await env.AUTH_DB.prepare(
      "SELECT id FROM product_update_campaigns WHERE id = ? AND product_code = 'OMY_PLAY' LIMIT 1",
    ).bind(campaignId).first<{ id: string }>()
    const user = await env.AUTH_DB.prepare(
      'SELECT id,is_verified,email FROM users WHERE id = ? LIMIT 1',
    ).bind(userId).first<{ id: string; is_verified?: number; email?: string | null }>()
    if (!campaign || !user) {
      return json({ error: 'Unsubscribe target not found' }, 404)
    }

    const prior = await env.AUTH_DB.prepare(
      'SELECT marketing_consent FROM user_consents WHERE user_id = ? LIMIT 1',
    ).bind(userId).first<{ marketing_consent?: number }>()
    const wasEnabled = Number(prior?.marketing_consent ?? 0) === 1

    // Suppression is written first: a partial failure still fails closed for campaign sends.
    await env.AUTH_DB.prepare(`
      INSERT INTO marketing_suppressions (user_id,reason,source,campaign_id,created_at,updated_at)
      VALUES (?,'USER_UNSUBSCRIBED','ONE_CLICK',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        reason = CASE
          WHEN marketing_suppressions.reason IN ('PROVIDER_BOUNCE','PROVIDER_COMPLAINT','ADMIN_SUPPRESSION')
            THEN marketing_suppressions.reason
          ELSE 'USER_UNSUBSCRIBED'
        END,
        source = 'ONE_CLICK',
        campaign_id = excluded.campaign_id,
        updated_at = CURRENT_TIMESTAMP
    `).bind(userId, campaignId).run()

    await env.AUTH_DB.prepare(`
      INSERT INTO user_consents (user_id,marketing_consent,marketing_updated_at,updated_at)
      VALUES (?,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        marketing_consent = 0,
        marketing_updated_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    `).bind(userId).run()

    if (wasEnabled) {
      await env.AUTH_DB.prepare(`
        INSERT INTO consent_events (id,user_id,policy_type,policy_version,action,source,occurred_at)
        VALUES (?,?,'marketing',NULL,'withdrawn','account',CURRENT_TIMESTAMP)
      `).bind(crypto.randomUUID(), userId).run()
    }

    return json({ ok: true, unsubscribed: true })
  } catch (error) {
    console.error('[auth/marketing] one-click unsubscribe failed:', error instanceof Error ? error.name : 'UnknownError')
    return json({ error: 'Unsubscribe could not be completed' }, 503)
  }
}
