// Public information only: never query Atlas or identity databases here.
export const CUSTOMER_SERVICES = Object.freeze([
  Object.freeze({ id: 'phones', title: 'Phones & accessories', description: 'Visit the shop to ask about available phones, accessories and compatible items.', detail: 'Availability is confirmed in person or by enquiry.' }),
  Object.freeze({ id: 'electronics', title: 'Electronics', description: 'Explore the electronics currently available at the physical shop.', detail: 'Ask about a specific item before travelling.' }),
  Object.freeze({ id: 'agency', title: 'Mobile-money agency', description: 'Access agency services at the shop in person.', detail: 'Transactions are handled at the physical location, not through this website.' }),
])

const ORIGINS = new Set(['https://otya.site', 'https://space.otya.site'])
export const CUSTOMER_OVERVIEW_PATH = '/v1/client/overview'

export function customerOverview(request) {
  const origin = request.headers.get('origin') || ''
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-otya-api-version': '1',
    vary: 'Origin',
  })
  const json = (body, status = 200) => new Response(request.method === 'HEAD' ? null : JSON.stringify(body), { status, headers })
  if (origin && !ORIGINS.has(origin)) return json({ error: 'origin_not_allowed' }, 403)
  if (origin) {
    headers.set('access-control-allow-origin', origin)
    headers.set('access-control-expose-headers', 'x-otya-request-id, x-otya-api-version')
  }
  if (new URL(request.url).search) return json({ error: 'unsupported_query' }, 400)
  if (request.method === 'OPTIONS') {
    const method = request.headers.get('access-control-request-method')
    const requested = (request.headers.get('access-control-request-headers') || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
    if (!origin || !['GET', 'HEAD'].includes(method) || requested.some(x => x !== 'accept')) return json({ error: 'cors_not_allowed' }, 403)
    headers.set('access-control-allow-methods', 'GET, HEAD')
    headers.set('access-control-allow-headers', 'accept')
    return new Response(null, { status: 204, headers })
  }
  if (!['GET', 'HEAD'].includes(request.method)) {
    headers.set('allow', 'GET, HEAD, OPTIONS')
    return json({ error: 'method_not_allowed' }, 405)
  }
  return json({
    schemaVersion: 1,
    shop: { location: 'Old Market, Mbirizi, Lwengo, Uganda', mode: 'in_person' },
    services: CUSTOMER_SERVICES,
    onlineTransactions: false,
  })
}
