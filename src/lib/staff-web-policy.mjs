import { resolveWorkspaceAccess } from './workspace-access.mjs'

// A verified OID is not sufficient. Staff must have a live company membership
// or the configured owner identity. Failure to resolve membership denies access.
/** @param {Parameters<typeof resolveWorkspaceAccess>[0]} input */
export async function resolveStaffWebAccess(input) {
  const user = input.user && typeof input.user === 'object'
    ? /** @type {Record<string, unknown>} */ (input.user) : {}
  if (user.is_verified !== true && user.is_verified !== 1) return null
  const workspace = await resolveWorkspaceAccess(input)
  return workspace.owner || workspace.opoint === 'active' ? workspace : null
}
