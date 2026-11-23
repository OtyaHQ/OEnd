interface PhoneVerificationEnv {}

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

/**
 * Phone verification previously depended on Telegram Gateway. Telegram is no
 * longer an authentication or OTP provider. Keep a deterministic tombstone so
 * older clients fail closed instead of falling back to Telegram.
 */
export async function handlePhoneVerification(request: Request, _env?: PhoneVerificationEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== '/auth/phone/request' && url.pathname !== '/auth/phone/verify') return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  return json({
    error: 'Telegram phone verification is disabled. Verify your OTYA account by email; phone verification is unavailable.',
    code: 'TELEGRAM_OTP_DISABLED',
  }, 410)
}
