import { verifyJwt } from './crypto'

interface D1Statement {
  bind(...values: unknown[]): D1Statement
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number } }>
}

interface D1Database {
  prepare(query: string): D1Statement
  batch?(statements: D1Statement[]): Promise<unknown>
}

interface Env {
  AUTH_DB: D1Database
  AUTH_JWT_SECRET: string
}

export const TERMS_VERSION = '2026-11-24'
export const PRIVACY_VERSION = '2026-11-24'

// Schema ownership: migrations/20261126_user_consent.sql. No runtime DDL.
async function commitConsentChanges(db: D1Database, statements: D1Statement[]): Promise<void> {
  if (!db.batch) throw new Error('Atomic consent storage unavailable')
  await db.batch(statements)
}

async function userIdFromRequest(request: Request, env: Env): Promise<string | null> {
  const header = request.headers.get('Authorization')
  if (!header?.startsWith('Bearer ')) return null
  const payload = await verifyJwt(header.slice(7), env.AUTH_JWT_SECRET)
  return payload?.sub ?? null
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function recordConsentEvent(
  db: D1Database,
  userId: string,
  policyType: 'terms' | 'privacy' | 'marketing',
  policyVersion: string | null,
  action: 'accepted' | 'declined' | 'withdrawn',
  source: 'registration' | 'account',
): D1Statement {
  return db.prepare(`
    INSERT INTO consent_events (
      id, user_id, policy_type, policy_version, action, source, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
  `).bind(crypto.randomUUID(), userId, policyType, policyVersion, action, source)
}

async function readConsentHistory(db: D1Database, userId: string): Promise<Record<string, unknown>[]> {
  const result = await db.prepare(`
    SELECT policy_type, policy_version, action, source, occurred_at
    FROM consent_events
    WHERE user_id = ?
    ORDER BY occurred_at DESC, rowid DESC
    LIMIT 100
  `).bind(userId).all<Record<string, unknown>>()
  return result.results
}
export async function recordRegistrationConsent(
  env: Env,
  userId: string,
  marketingConsent: boolean,
): Promise<void> {
  const registration = env.AUTH_DB.prepare(`
    INSERT INTO user_consents (
      user_id, terms_accepted, terms_version, terms_accepted_at,
      privacy_accepted, privacy_version, privacy_accepted_at,
      marketing_consent, marketing_updated_at, updated_at
    ) VALUES (?, 1, ?, datetime('now'), 1, ?, datetime('now'), ?, datetime('now'), datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      terms_accepted = 1,
      terms_version = excluded.terms_version,
      terms_accepted_at = datetime('now'),
      privacy_accepted = 1,
      privacy_version = excluded.privacy_version,
      privacy_accepted_at = datetime('now'),
      marketing_consent = excluded.marketing_consent,
      marketing_updated_at = datetime('now'),
      updated_at = datetime('now')
  `).bind(userId, TERMS_VERSION, PRIVACY_VERSION, marketingConsent ? 1 : 0)

  await commitConsentChanges(env.AUTH_DB, [registration,
    recordConsentEvent(env.AUTH_DB, userId, 'terms', TERMS_VERSION, 'accepted', 'registration'),
    recordConsentEvent(env.AUTH_DB, userId, 'privacy', PRIVACY_VERSION, 'accepted', 'registration'),
    recordConsentEvent(
      env.AUTH_DB, userId, 'marketing', null,
      marketingConsent ? 'accepted' : 'declined', 'registration',
    ),
  ])
}

export async function handleConsentRoute(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== '/auth/consent') return null

  const userId = await userIdFromRequest(request, env)
  if (!userId) return json({ error: 'Authorization required' }, 401)

  if (request.method === 'GET') {
    const row = await env.AUTH_DB.prepare(
      'SELECT * FROM user_consents WHERE user_id = ?'
    ).bind(userId).first<Record<string, unknown>>()
    const history = await readConsentHistory(env.AUTH_DB, userId)
    return json({
      ok: true,
      terms_version: TERMS_VERSION,
      privacy_version: PRIVACY_VERSION,
      consent: row ?? {
        user_id: userId,
        terms_accepted: 0,
        privacy_accepted: 0,
        marketing_consent: 0,
      },
      history,
    })
  }

  if (request.method === 'PATCH') {
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> }
    catch { return json({ error: 'Invalid JSON body' }, 400) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Invalid JSON body' }, 400)

    const hasTerms = body.terms_accepted !== undefined
    const hasPrivacy = body.privacy_accepted !== undefined
    const hasMarketing = body.marketing_consent !== undefined
    if (!hasTerms && !hasPrivacy && !hasMarketing) {
      return json({ error: 'No consent fields supplied' }, 400)
    }

    if (hasTerms && body.terms_accepted !== true) {
      return json({ error: 'terms_accepted may only be set to true' }, 400)
    }
    if (hasPrivacy && body.privacy_accepted !== true) {
      return json({ error: 'privacy_accepted may only be set to true' }, 400)
    }
    if (hasMarketing && typeof body.marketing_consent !== 'boolean') {
      return json({ error: 'marketing_consent must be true or false' }, 400)
    }
    if (hasTerms && body.terms_version !== TERMS_VERSION) {
      return json({ error: 'Current Terms of Service must be accepted', terms_version: TERMS_VERSION }, 409)
    }
    if (hasPrivacy && body.privacy_version !== PRIVACY_VERSION) {
      return json({ error: 'Current Privacy Policy must be accepted', privacy_version: PRIVACY_VERSION }, 409)
    }

    const db = env.AUTH_DB
    const statements: D1Statement[] = [db.prepare(`
      INSERT INTO user_consents (user_id, updated_at)
      VALUES (?, datetime('now'))
      ON CONFLICT(user_id) DO NOTHING
    `).bind(userId)]

    if (hasTerms) {
      statements.push(
        // Record a newly acknowledged version only once, even when requests
        // are retried concurrently after a slow or uncertain response.
        db.prepare(`
          INSERT INTO consent_events (id, user_id, policy_type, policy_version, action, source, occurred_at)
          SELECT ?, user_id, 'terms', ?, 'accepted', 'account', datetime('now')
          FROM user_consents WHERE user_id = ? AND (terms_accepted <> 1 OR terms_version IS NOT ?)
        `).bind(crypto.randomUUID(), TERMS_VERSION, userId, TERMS_VERSION),
        db.prepare(`
          UPDATE user_consents SET terms_accepted = 1, terms_version = ?,
            terms_accepted_at = datetime('now'), updated_at = datetime('now')
          WHERE user_id = ? AND (terms_accepted <> 1 OR terms_version IS NOT ?)
        `).bind(TERMS_VERSION, userId, TERMS_VERSION),
      )
    }
    if (hasPrivacy) {
      statements.push(
        // Record a newly acknowledged version only once, even when requests
        // are retried concurrently after a slow or uncertain response.
        db.prepare(`
          INSERT INTO consent_events (id, user_id, policy_type, policy_version, action, source, occurred_at)
          SELECT ?, user_id, 'privacy', ?, 'accepted', 'account', datetime('now')
          FROM user_consents WHERE user_id = ? AND (privacy_accepted <> 1 OR privacy_version IS NOT ?)
        `).bind(crypto.randomUUID(), PRIVACY_VERSION, userId, PRIVACY_VERSION),
        db.prepare(`
          UPDATE user_consents SET privacy_accepted = 1, privacy_version = ?,
            privacy_accepted_at = datetime('now'), updated_at = datetime('now')
          WHERE user_id = ? AND (privacy_accepted <> 1 OR privacy_version IS NOT ?)
        `).bind(PRIVACY_VERSION, userId, PRIVACY_VERSION),
      )
    }
    if (hasMarketing) {
      const requested = body.marketing_consent ? 1 : 0
      // Record only a real preference transition, using the row inside the same
      // serialized batch rather than an earlier, race-prone snapshot.
      statements.push(
        db.prepare(`
          INSERT INTO consent_events (id, user_id, policy_type, policy_version, action, source, occurred_at)
          SELECT ?, user_id, 'marketing', NULL, ?, 'account', datetime('now')
          FROM user_consents WHERE user_id = ? AND marketing_consent <> ?
        `).bind(crypto.randomUUID(), body.marketing_consent ? 'accepted' : 'withdrawn', userId, requested),
        db.prepare(`
          UPDATE user_consents SET marketing_consent = ?,
            marketing_updated_at = datetime('now'), updated_at = datetime('now')
          WHERE user_id = ?
        `).bind(requested, userId),
      )
    }
    await commitConsentChanges(db, statements)

    const row = await env.AUTH_DB.prepare(
      'SELECT * FROM user_consents WHERE user_id = ?'
    ).bind(userId).first<Record<string, unknown>>()
    const history = await readConsentHistory(env.AUTH_DB, userId)

    return json({
      ok: true,
      terms_version: TERMS_VERSION,
      privacy_version: PRIVACY_VERSION,
      consent: row,
      history,
    })
  }

  return json({ error: 'Method not allowed' }, 405)
}
