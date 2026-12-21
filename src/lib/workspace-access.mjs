// Presentation-only access discovery. The O owner grant and OPoint backend
// still enforce authorization independently on every protected operation.
const statuses = { active: 'active', none: 'none', unavailable: 'unavailable' }

/**
 * @param {{user?: unknown, ownerEmails: Set<string>, point?: {fetch(request: Request): Promise<Response>}, accessToken: string}} input
 */
export async function resolveWorkspaceAccess({ user, ownerEmails, point, accessToken }) {
  const identity = user && typeof user === 'object' ? /** @type {Record<string, unknown>} */ (user) : {}
  const email = typeof identity.email === 'string' ? identity.email.trim().toLowerCase() : ''
  const verified = identity.is_verified === true || identity.is_verified === 1
  const owner = Boolean(verified && email && ownerEmails.has(email))
  if (typeof identity.id !== 'string' || !identity.id || !accessToken) {
    return { owner: false, opoint: statuses.unavailable }
  }
  if (!point?.fetch) return { owner, opoint: statuses.unavailable }
  try {
    const response = await point.fetch(new Request('https://opoint.internal/v1/me', {
      headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
      redirect: 'manual',
    }))
    if (!response.ok) return { owner, opoint: statuses.unavailable }
    const payload = await response.json()
    const data = payload?.data
    if (data?.userId !== identity.id || !Array.isArray(data.memberships)) return { owner, opoint: statuses.unavailable }
    const active = data.memberships.some(membership =>
      membership?.status === 'ACTIVE' && ['SETUP', 'ACTIVE'].includes(membership.company_status) &&
      typeof membership.company_id === 'string' && membership.company_id.length > 0)
    return { owner, opoint: active ? statuses.active : statuses.none }
  } catch {
    return { owner, opoint: statuses.unavailable }
  }
}
