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
 * Phone verification by Telegram Gateway has been retired. Telegram is a
 * communications/notification channel only and must not deliver OTPs or prove
 * account ownership. Keep the routes fail-closed for older clients until a
 * separate, approved non-Telegram SMS provider exists.
 */
export async function handlePhoneVerification(request: Request): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== '/auth/phone/request' && url.pathname !== '/auth/phone/verify') return null
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  return json({
    error: 'Phone verification is currently unavailable.',
    code: 'PHONE_VERIFICATION_UNAVAILABLE',
    message: 'Telegram is not used for sign-in, OTP or phone verification. Your verified email and existing authenticator security remain available.',
  }, 410)
}
