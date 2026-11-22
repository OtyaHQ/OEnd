import { DurableObject } from 'cloudflare:workers'
import { handleOwnerConsole } from './owner-console.mjs'
import {
  attachOwnerRuntimeStatus,
  consumeOwnerChatQuota,
  isOwnerAgentAuthorized,
  isOwnerChatRequest,
  isOwnerConsolePath,
  ownerAgentRuntimeSnapshot,
  ownerAgentScope,
  recordOwnerAgentRequest,
} from './owner-agent-state.mjs'

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  },
})

function unauthorized() {
  return json({ error: 'Owner verification is required.' }, 401)
}

/**
 * Private, one-instance-per-owner coordination layer for O.
 *
 * OEnd verifies the owner bearer, trusted-device ID and owner grant through
 * OID before setting X-OTYA-Admin-ID. This Durable Object independently checks
 * the private service token and owner scope. It stores only bounded runtime
 * metadata and a chat quota; conversation contents and approvals stay in D1
 * and the existing owner-action store.
 */
export class OtyaOwnerAgent extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url)
    if (!isOwnerConsolePath(url.pathname)) return json({ error: 'Not found' }, 404)
    if (!['GET', 'POST'].includes(request.method)) {
      return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, POST' })
    }
    if (!isOwnerAgentAuthorized(request, this.env.INTERNAL_SECRET)) return unauthorized()
    if (ownerAgentScope(request) !== 'primary') return unauthorized()

    if (url.pathname.endsWith('/runtime') && request.method === 'GET') {
      return json({ ok: true, runtime: await ownerAgentRuntimeSnapshot(this.ctx.storage) })
    }

    if (isOwnerChatRequest(request, url.pathname)) {
      const quota = await consumeOwnerChatQuota(this.ctx.storage)
      if (!quota.allowed) {
        return json(
          { error: 'Too many O chat requests. Try again shortly.', code: 'OWNER_CHAT_RATE_LIMITED' },
          429,
          { 'Retry-After': String(quota.retryAfterSeconds) },
        )
      }
    }

    const startedAt = Date.now()
    let response
    try {
      response = await handleOwnerConsole(request, this.env)
    } catch {
      await recordOwnerAgentRequest(this.ctx.storage, {
        path: url.pathname,
        status: 503,
        durationMs: Date.now() - startedAt,
      })
      return json({ error: 'O owner runtime is temporarily unavailable.' }, 503)
    }

    await recordOwnerAgentRequest(this.ctx.storage, {
      path: url.pathname,
      status: response.status,
      durationMs: Date.now() - startedAt,
    })

    if (url.pathname.endsWith('/status') && request.method === 'GET') {
      return attachOwnerRuntimeStatus(response, this.ctx.storage)
    }
    return response
  }
}

/** The binding is callable only after the trusted OEnd -> OID owner gateway. */
export async function ownerAgentFetch(request, env) {
  const url = new URL(request.url)
  if (!isOwnerConsolePath(url.pathname)) return json({ error: 'Not found' }, 404)
  if (!isOwnerAgentAuthorized(request, env.INTERNAL_SECRET)) return unauthorized()
  const ownerScope = ownerAgentScope(request)
  if (!ownerScope) return unauthorized()
  if (!env.OWNER_AGENT?.idFromName || !env.OWNER_AGENT?.get) {
    return json({ error: 'O durable owner runtime is not configured.' }, 503)
  }
  const objectId = env.OWNER_AGENT.idFromName(`owner:${ownerScope}`)
  return env.OWNER_AGENT.get(objectId).fetch(request)
}
