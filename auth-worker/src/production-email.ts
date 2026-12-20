import { generateOtp } from './crypto'
import { sendResendEmail } from './resend'

interface KVLike {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

export interface ProductionEmailEnv {
  AUTH_KV: KVLike
  AUTH_JWT_SECRET: string
  RESEND_API_KEY?: string
}

const VERIFY_TTL = 10 * 60
const LAST_LOGIN_NETWORK_TTL = 90 * 24 * 60 * 60

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function verificationDigest(env: ProductionEmailEnv, userId: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.AUTH_JWT_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode('otya-otp:verify-email:' + userId + ':' + code.trim().toUpperCase()),
  )
  return 'hmac-sha256:' + toHex(new Uint8Array(signature))
}

function userFromResponse(response: Response): Promise<{ id?: string; email?: string | null; name?: string | null } | null> {
  return response.clone().json().then(data => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null
    const user = (data as { user?: unknown }).user
    return user && typeof user === 'object' && !Array.isArray(user)
      ? user as { id?: string; email?: string | null; name?: string | null }
      : null
  }).catch(() => null)
}

/** Registration owns exactly one automatic email: the verification code. */
export async function deliverRegistrationEmails(response: Response, env: ProductionEmailEnv): Promise<void> {
  if (!response.ok) return
  const user = await userFromResponse(response)
  const userId = String(user?.id ?? '').trim()
  const email = String(user?.email ?? '').trim().toLowerCase()
  if (!userId || !email) return

  const name = String(user?.name ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'there'
  const code = generateOtp()
  const key = 'verify_otp:' + userId
  const digest = await verificationDigest(env, userId, code)
  await env.AUTH_KV.put(key, digest, { expirationTtl: VERIFY_TTL })

  try {
    await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya <noreply@otya.site>',
      to: [email],
      subject: 'Your Otya verification code',
      text: [
        'Hi ' + name + ',',
        '',
        'Use this code to verify your Otya email address:',
        '',
        code,
        '',
        'This code expires in 10 minutes.',
        'Only the newest verification code will work.',
        '',
        'If you did not create this Otya account, you can ignore this message.',
        '— Otya',
      ].join('\n'),
      idempotencyKey: 'otya:registration-verification:' + userId + ':' + crypto.randomUUID(),
      tags: [
        { name: 'category', value: 'account-security' },
        { name: 'purpose', value: 'email-verification' },
      ],
    })
  } catch (error) {
    // Keep the short-lived digest: a timeout may follow successful acceptance.
    console.error(
      '[auth/email] Registration verification delivery failed:',
      error instanceof Error ? error.name : 'UnknownError',
    )
  }
}

/** Hash the edge-supplied client address so raw IP addresses are not retained in login baselines. */
async function networkFingerprint(env: ProductionEmailEnv, request: Request): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP')?.trim() ?? ''
  if (!ip) return ''
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.AUTH_JWT_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode('otya:new-device-network:' + ip),
  )
  return toHex(new Uint8Array(signature))
}

export async function deliverNewDeviceAlert(
  request: Request,
  response: Response,
  env: ProductionEmailEnv,
): Promise<void> {
  if (!response.ok) return
  const user = await userFromResponse(response)
  const userId = String(user?.id ?? '').trim()
  const email = String(user?.email ?? '').trim().toLowerCase()
  if (!userId || !email) return

  const fingerprint = await networkFingerprint(env, request).catch(error => {
    console.error(
      '[auth/email] New-device fingerprint unavailable:',
      error instanceof Error ? error.name : 'UnknownError',
    )
    return ''
  })
  if (!fingerprint) return

  const key = 'resend_last_login_network:' + userId
  const legacyKey = 'resend_last_login_ip:' + userId
  const currentIp = request.headers.get('CF-Connecting-IP')?.trim() ?? ''
  let previous: string | null = null
  let legacy: string | null = null
  try {
    [previous, legacy] = await Promise.all([
      env.AUTH_KV.get(key),
      env.AUTH_KV.get(legacyKey),
    ])
  } catch (error) {
    console.error(
      '[auth/email] New-device state update failed:',
      error instanceof Error ? error.name : 'UnknownError',
    )
    return
  }

  // Remove an old raw-IP baseline only after comparing it in memory with the
  // current edge IP. A changed network must still trigger the security alert.
  if (!previous && legacy && legacy === currentIp) {
    await env.AUTH_KV.put(key, fingerprint, { expirationTtl: LAST_LOGIN_NETWORK_TTL })
    await env.AUTH_KV.delete(legacyKey)
    return
  }
  if (previous === fingerprint) {
    if (legacy) await env.AUTH_KV.delete(legacyKey)
    return
  }
  if (!previous && !legacy) {
    await env.AUTH_KV.put(key, fingerprint, { expirationTtl: LAST_LOGIN_NETWORK_TTL })
    return
  }

  const localTime = new Intl.DateTimeFormat('en-UG', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Kampala',
  }).format(new Date())

  try {
    await sendResendEmail(env.RESEND_API_KEY, {
      from: 'Otya <noreply@otya.site>',
      to: [email],
      subject: 'New login to your Otya account',
      // The generic hosted security-alert template omits the canonical link.
      skipTemplate: true,
      text: [
        'We detected a sign-in to your Otya Account from a network not seen before.',
        '',
        'Time: ' + localTime + ' (East Africa Time)',
        '',
        'If this was you, no action is needed.',
        'If it was not you, review your active sessions and change your password:',
        'https://space.otya.site/account/security',
        '',
        'Never share your password, verification codes or recovery codes.',
        '— Otya Security',
      ].join('\n'),
      idempotencyKey: 'otya:new-device:' + userId + ':' + fingerprint.slice(-24) + ':' + Math.floor(Date.now() / 600000),
      tags: [
        { name: 'category', value: 'account-security' },
        { name: 'purpose', value: 'new-device-alert' },
      ],
    })
    // Advance the privacy-preserving baseline only after provider acceptance.
    await env.AUTH_KV.put(key, fingerprint, { expirationTtl: LAST_LOGIN_NETWORK_TTL })
    if (legacy) await env.AUTH_KV.delete(legacyKey)
  } catch (error) {
    console.error(
      '[auth/email] New-device alert delivery failed:',
      error instanceof Error ? error.name : 'UnknownError',
    )
  }
}
