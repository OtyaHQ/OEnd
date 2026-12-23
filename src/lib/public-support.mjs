// Shared guest-safe O support guidance. No model or private account access is
// needed for these approved answers, and requests never contain customer data.
export const PUBLIC_SUPPORT_PATH = '/v1/support/topics'
export const SUPPORT_TOPICS = Object.freeze([
  Object.freeze({ id: 'visit', title: 'Visit Otya', answer: 'You can visit the Otya shop in Mbirizi, Lwengo. You do not need an account, phone number or the app just to visit the shop.' }),
  Object.freeze({ id: 'app', title: 'Get the Otya app', answer: 'The Android app is optional. Only install a verified release from the official Otya website. You can still get help and visit the shop without it.' }),
  Object.freeze({ id: 'account', title: 'Customer account', answer: 'Customer sign-in and registration belong in the Android application. If you cannot access your account, contact Otya support. Staff access is provided separately.' }),
  Object.freeze({ id: 'code', title: 'Verification code', answer: 'Check your inbox or messages and wait before requesting another code. Never share any verification code, password or recovery code with anyone, including support.' }),
  Object.freeze({ id: 'payment', title: 'Shop payments', answer: 'Purchases and mobile-money services are handled in person at the shop. Never share your mobile-money PIN or payment credentials.' }),
  Object.freeze({ id: 'human', title: 'Speak to Otya', answer: 'Contact support@otya.site for account, service or security issues. Do not include passwords, verification codes or sensitive payment information.' }),
])
export function publicSupport(request) {
  const method = request.method
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' }
  if (method !== 'GET' && method !== 'HEAD') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...headers, 'Cache-Control': 'no-store', Allow: 'GET, HEAD' } })
  return new Response(method === 'HEAD' ? null : JSON.stringify({ schemaVersion: 1, mode: 'approved_guidance', topics: SUPPORT_TOPICS }), { headers })
}
