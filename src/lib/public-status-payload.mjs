/** @typedef {'operational'|'degraded'} PublicState */
/** @typedef {{status: PublicState, components: {website: PublicState, accounts: PublicState, O: PublicState}, checkedAt: string}} PublicSnapshot */
const allowed = new Set(['operational', 'degraded']);
export const MAX_PUBLIC_STATUS_AGE_MS = 240_000;
// The endpoint allows three minutes of edge caching; allow one further
// minute for polling and modest clock skew, but not indefinite staleness.
/**
 * @param {unknown} value
 * @param {number} [now]
 * @returns {PublicSnapshot|null}
 */
export function validatePublicStatus(value, now = Date.now()) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { status, components, checkedAt } = /** @type {Record<string, any>} */ (value);
  if (!allowed.has(status) || !components || typeof components !== 'object' ||
      Array.isArray(components) || typeof checkedAt !== 'string' ||
      Object.keys(components).sort().join(',') !== 'O,accounts,website') return null;
  const { website, accounts, O } = components;
  if (![website, accounts, O].every(state => allowed.has(state))) return null;
  const expected = [website, accounts, O].every(state => state === 'operational')
    ? 'operational' : 'degraded';
  if (status !== expected) return null;
  const timestamp = Date.parse(checkedAt);
  if (!Number.isFinite(now) || !Number.isFinite(timestamp) ||
      timestamp > now + 60_000 || now - timestamp > MAX_PUBLIC_STATUS_AGE_MS) return null;
  return { status, components: { website, accounts, O }, checkedAt };
}
