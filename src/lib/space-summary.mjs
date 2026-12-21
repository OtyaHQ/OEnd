// Read-only Space overview. Missing or malformed metadata is not an empty list.
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

async function readPayload(fetchAccount, path) {
  const response = await fetchAccount(path)
  if (!response.ok) throw new Error('account_summary_unavailable')
  const data = await response.json()
  if (!isRecord(data) || data.ok !== true) throw new Error('account_summary_unavailable')
  return data
}

function listOrUnavailable(value, field) {
  return Array.isArray(value) && value.every(entry => isRecord(entry) && typeof entry[field] === 'string')
    ? value
    : null
}

export async function loadSpaceSummary(fetchAccount) {
  // Establish the account first; do not load supplementary data for an
  // unconfirmed account. The caller provides one deadline for the overview.
  const account = await readPayload(fetchAccount, 'account')
  if (!isRecord(account.user) || typeof account.user.id !== 'string' || !account.user.id ||
    ['email', 'name', 'otya_id'].some(field => account.user[field] != null && typeof account.user[field] !== 'string')) {
    throw new Error('account_summary_unavailable')
  }
  const availability = account.metadata_availability
  const [sessions, factor] = await Promise.all([
    readPayload(fetchAccount, 'sessions').catch(() => null),
    readPayload(fetchAccount, '2fa/status').catch(() => null),
  ])
  const validSessions = listOrUnavailable(sessions?.sessions, 'id')
  return {
    user: account.user,
    identities: availability?.identities === false ? null : listOrUnavailable(account.identities, 'provider'),
    products: availability?.products === false ? null : listOrUnavailable(account.products, 'product_id'),
    sessions: validSessions,
    twoFactorEnabled: typeof factor?.enabled === 'boolean' ? factor.enabled : null,
  }
}
