import type { D1Database } from './db'

export type AccountEmailOtpPurpose = 'verify-email' | 'password-reset'
export interface AccountEmailOtpEnv {
  AUTH_DB: D1Database
  AUTH_JWT_SECRET: string
}
export const ACCOUNT_EMAIL_OTP_TTL_SECONDS = 600
export const ACCOUNT_EMAIL_OTP_RESEND_COOLDOWN_SECONDS = 60
export const ACCOUNT_EMAIL_OTP_CODE = /^[A-Z][0-9]{4}$/

async function codeDigest(env: AccountEmailOtpEnv, purpose: AccountEmailOtpPurpose, userId: string, email: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.AUTH_JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const message = JSON.stringify(['otya-account-email-otp-v1', purpose, userId, email.trim().toLowerCase(), code.trim().toUpperCase()])
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Reserve one send per purpose and account in the cooldown, without storing plaintext. */
export async function issueAccountEmailOtp(env: AccountEmailOtpEnv, purpose: AccountEmailOtpPurpose, userId: string, email: string, code: string): Promise<boolean> {
  if (!ACCOUNT_EMAIL_OTP_CODE.test(code)) throw new Error('Invalid account OTP format')
  const digest = await codeDigest(env, purpose, userId, email, code)
  const expiresAt = Math.floor(Date.now() / 1000) + ACCOUNT_EMAIL_OTP_TTL_SECONDS
  const issued = await env.AUTH_DB.prepare(`
    INSERT INTO account_email_otp_challenges (user_id, purpose, code_digest, expires_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, purpose) DO UPDATE SET code_digest = excluded.code_digest, expires_at = excluded.expires_at
    WHERE account_email_otp_challenges.expires_at <= excluded.expires_at - ?
  `).bind(userId, purpose, digest, expiresAt, ACCOUNT_EMAIL_OTP_RESEND_COOLDOWN_SECONDS).run()
  return issued.meta.changes === 1
}

/** SQLite serializes this conditional delete: only one concurrent submission can consume a challenge. */
export async function consumeAccountEmailOtp(env: AccountEmailOtpEnv, purpose: AccountEmailOtpPurpose, userId: string, email: string, code: string): Promise<boolean> {
  if (!ACCOUNT_EMAIL_OTP_CODE.test(code)) return false
  const digest = await codeDigest(env, purpose, userId, email, code)
  const now = Math.floor(Date.now() / 1000)
  const row = await env.AUTH_DB.prepare(`
    DELETE FROM account_email_otp_challenges
    WHERE user_id = ? AND purpose = ? AND code_digest = ? AND expires_at > ?
      AND EXISTS (SELECT 1 FROM users WHERE id = ? AND lower(trim(email)) = ?)
    RETURNING user_id
  `).bind(userId, purpose, digest, now, userId, email.trim().toLowerCase()).first<{ user_id: string }>()
  return row !== null
}

export async function cleanupAccountEmailOtps(env: Pick<AccountEmailOtpEnv, 'AUTH_DB'>, now = Date.now()): Promise<void> {
  await env.AUTH_DB.prepare('DELETE FROM account_email_otp_challenges WHERE expires_at <= ?').bind(Math.floor(now / 1000)).run()
}

/** One source of truth for transactional code copy and expiry. */
export function accountEmailOtpText(purpose: AccountEmailOtpPurpose, code: string, name?: string): string {
  return [
    ...(name ? ['Hi ' + name + ',', ''] : []),
    purpose === 'password-reset' ? 'Use this code to reset your Otya Account password:' : 'Use this code to verify your Otya email address:',
    '', code, '',
    'This code expires in ' + ACCOUNT_EMAIL_OTP_TTL_SECONDS / 60 + ' minutes and can be used once.',
    'Only the newest verification code will work.',
    'It contains 1 uppercase letter followed by 4 digits.',
    'Never share this code with anyone, including Otya support.',
    '',
    'Enter the code only in the official Otya app or at https://space.otya.site.',
    'If you did not request this, you can ignore this message.',
    '— Otya Security',
  ].join('\n')
}
