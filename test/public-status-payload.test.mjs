import test from 'node:test'
import assert from 'node:assert/strict'
import { validatePublicStatus, MAX_PUBLIC_STATUS_AGE_MS } from '../src/lib/public-status-payload.mjs'
const now = Date.parse('2026-12-24T06:00:00Z')
const good = () => ({ status: 'operational', components: { website: 'operational', accounts: 'operational', O: 'operational' }, checkedAt: new Date(now).toISOString() })
test('status validates and projects only bounded public fields', () => {
  assert.deepEqual(validatePublicStatus({...good(), untrusted: 'discard'}, now), good())
  const degraded = good(); degraded.components.accounts = 'degraded'; degraded.status = 'degraded'
  assert.deepEqual(validatePublicStatus(degraded, now), degraded)
})
test('status rejects unknown, incomplete, contradictory, stale, future and invalid observations', () => {
  for (const value of [null, [], {}, {...good(), checkedAt:'invalid'},
    {...good(), checkedAt:new Date(now-MAX_PUBLIC_STATUS_AGE_MS-1).toISOString()},
    {...good(), checkedAt:new Date(now+60_001).toISOString()},
    {...good(), components: {website:'operational', accounts:'operational'}},
    {...good(), components: {...good().components, hidden:'operational'}},
    {...good(), components: {...good().components, O:'unknown'}},
    {...good(), components: {...good().components, O:'degraded'}}]) {
    assert.equal(validatePublicStatus(value, now), null)
  }
})
