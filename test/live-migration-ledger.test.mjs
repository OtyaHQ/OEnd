import test from 'node:test'
import assert from 'node:assert/strict'
import { compareMigrationLedger } from '../scripts/verify-live-migration-ledger.mjs'

const names = Array.from({ length: 16 }, (_, i) => String(i + 1).padStart(4, '0') + '_migration.sql')
const response = names => [{ success: true, results: names.map(name => ({ name })) }]

test('exact unordered ledger is accepted', () => {
  assert.deepEqual(compareMigrationLedger(names, response([...names].reverse())), { missing: [], unexpected: [] })
})
test('missing migration beyond the old 12-line output window blocks readiness', () => {
  assert.deepEqual(compareMigrationLedger(names, response(names.slice(0, -1))), { missing: [names.at(-1)], unexpected: [] })
})
test('unknown or missing migration names are surfaced separately', () => {
  assert.deepEqual(compareMigrationLedger(names, response([...names.slice(1), '20261221_other.sql'])), { missing: [names[0]], unexpected: ['20261221_other.sql'] })
})
test('empty applied ledger is not a green result', () => {
  assert.deepEqual(compareMigrationLedger(names, response([])).missing, names)
})
test('duplicates and malformed provider data fail closed', () => {
  for (const bad of [null, {}, [], [{ success: false, results: [] }], [{ success: true }], response([names[0], names[0]]), response(['../private.sql']), response([null])]) {
    assert.throws(() => compareMigrationLedger(names, bad))
  }
})
test('an empty or invalid source directory cannot pass', () => {
  for (const bad of [[], ['garbage.sql'], [names[0], names[0]]]) assert.throws(() => compareMigrationLedger(bad, response([])))
})
