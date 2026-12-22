import { readFileSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const valid = name => typeof name === 'string' && /^[0-9]{4,8}_[A-Za-z0-9_-]+\.sql$/.test(name)

export function compareMigrationLedger(expected, envelope) {
  if (!Array.isArray(expected) || !expected.length || !expected.every(valid) || new Set(expected).size !== expected.length) {
    throw new Error('Invalid or empty source migration inventory')
  }
  if (!Array.isArray(envelope) || envelope.length !== 1 || envelope[0]?.success !== true || !Array.isArray(envelope[0].results)) {
    throw new Error('Invalid or unsuccessful D1 migration query')
  }
  const actual = envelope[0].results.map(row => row?.name)
  if (!actual.every(valid) || new Set(actual).size !== actual.length) {
    throw new Error('Malformed or duplicate applied migration entries')
  }
  const expectedNames = new Set(expected)
  const actualNames = new Set(actual)
  return {
    missing: expected.filter(name => !actualNames.has(name)).sort(),
    unexpected: actual.filter(name => !expectedNames.has(name)).sort(),
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [directory, responsePath] = process.argv.slice(2)
    if (!directory || !responsePath) throw new Error('Expected migration directory and D1 JSON response')
    const expected = readdirSync(directory, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.sql')).map(entry => entry.name)
    const result = compareMigrationLedger(expected, JSON.parse(readFileSync(responsePath, 'utf8')))
    if (result.missing.length || result.unexpected.length) {
      console.error('Migration ledger differs from source.')
      for (const name of result.missing) console.error('Missing: ' + name)
      for (const name of result.unexpected) console.error('Unexpected: ' + name)
      process.exitCode = 1
    } else {
      console.log('Applied migration names match all ' + expected.length + ' source SQL files.')
    }
  } catch {
    // Do not dump provider responses, credentials or raw parser errors.
    console.error('Migration ledger verification could not establish readiness.')
    process.exitCode = 1
  }
}
