const AUTH_REJECTION_KEY = 'telegram:webhook:auth-rejected:v1'

async function credentialFingerprint(env) {
  try {
    const binding = env?.TELEGRAM_BOT_TOKEN
    const token = typeof binding === 'string'
      ? binding
      : binding && typeof binding.get === 'function'
        ? String(await binding.get() || '')
        : ''
    if (!token) return null

    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(token),
    )
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    return null
  }
}

/**
 * Stops a scheduled webhook self-heal from retrying a Telegram credential
 * that Telegram has explicitly rejected. The marker stores only a SHA-256
 * fingerprint, never the bot token. A token rotation clears the marker
 * automatically; an authorised manual retry can bypass it with force=true.
 */
export async function runWithTelegramWebhookAuthCircuitBreaker(env, operation, { force = false } = {}) {
  const kv = env?.KV
  const fingerprint = await credentialFingerprint(env)

  if (force) {
    try {
      await kv?.delete?.(AUTH_REJECTION_KEY)
    } catch {
      // A failed marker cleanup must not prevent an authorised manual check.
    }
  } else if (kv?.get && fingerprint) {
    try {
      const raw = await kv.get(AUTH_REJECTION_KEY)
      if (raw) {
        let marker
        try {
          marker = JSON.parse(raw)
        } catch {
          marker = null
        }

        if (marker?.fingerprint && marker.fingerprint === fingerprint) {
          return { skipped: true, reason: 'telegram_credential_rejected' }
        }

        // A different credential fingerprint means the bot token changed.
        // Remove the stale marker and let the next check verify the new token.
        await kv.delete?.(AUTH_REJECTION_KEY)
      }
    } catch {
      // Fail open if KV is unavailable; the operation still reports its result.
    }
  }

  try {
    const result = await operation()
    return { skipped: false, result }
  } catch (error) {
    const unauthorized = error?.httpStatus === 401 || error?.apiErrorCode === 401
    if (unauthorized && fingerprint && kv?.put) {
      try {
        await kv.put(AUTH_REJECTION_KEY, JSON.stringify({
          fingerprint,
          rejectedAt: new Date().toISOString(),
          reason: 'telegram_unauthorized',
        }))
      } catch {
        // Preserve the original Telegram error if KV cannot persist the marker.
      }
    }
    throw error
  }
}
