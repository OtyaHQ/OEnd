import { NextRequest } from 'next/server'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { createLoopbackCustomerRecordsBinding, proxyCustomerRecordsBrowser } from '@/lib/customer-records-browser.mjs'

export const dynamic = 'force-dynamic'
type RecordsBinding = { fetch(request: Request): Promise<Response> }

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  // No production deployment configuration enables this rehearsal route.
  // Existing account-session cookies and security policy remain unchanged.
  let binding: RecordsBinding | undefined
  try {
    const { env } = await getCloudflareContext({ async: true })
    const settings = env as Record<string, unknown>
    if (settings.OTYA_CUSTOMER_RECORDS_REHEARSAL === 'true') {
      const candidate = settings.CUSTOMER_RECORDS as RecordsBinding | undefined
      if (candidate && typeof candidate.fetch === 'function') binding = candidate
    }
  } catch {}
  // A plain Next development server can point at the private synthetic host.
  // Production builds cannot activate this HTTP adapter.
  if (!binding && process.env.NODE_ENV === 'development' && process.env.OTYA_CUSTOMER_RECORDS_REHEARSAL === 'true') {
    const origin = process.env.OTYA_CUSTOMER_RECORDS_LOOPBACK_ORIGIN
    if (origin) {
      try { binding = createLoopbackCustomerRecordsBinding(origin) } catch {}
    }
  }
  const { path } = await context.params
  return proxyCustomerRecordsBrowser({
    request,
    parts: path,
    accessToken: request.cookies.get('__Host-otya_access')?.value,
    binding,
  })
}

export const GET = handle
export const POST = handle
export const DELETE = handle
