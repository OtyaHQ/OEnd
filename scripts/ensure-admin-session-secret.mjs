import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'

// Release check deliberately reads only binding metadata; Worker secret values are never retrievable here.
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
const apiToken = process.env.CLOUDFLARE_API_TOKEN
if (!accountId || !apiToken) {
  console.error('Cloudflare account and API credentials are required to inspect Admin session configuration.')
  process.exit(1)
}

const settingsUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/workers/scripts/oend/settings`
const response = await fetch(settingsUrl, {
  headers: { Authorization: `Bearer ${apiToken}`, Accept: 'application/json' },
  cache: 'no-store',
})

if (!response.ok) {
  console.error(`Could not inspect OEnd Worker settings (HTTP ${response.status}).`)
  process.exit(1)
}

const payload = await response.json().catch(() => null)
if (!payload?.success || !Array.isArray(payload?.result?.bindings)) {
  console.error('Cloudflare returned an unreadable OEnd Worker binding inventory.')
  process.exit(1)
}

// Worker settings expose binding names and types, never secret values. This
// avoids parsing human-oriented Wrangler CLI output or retrieving credentials.
const configured = payload.result.bindings.some(binding =>
  binding?.name === 'ADMIN_SESSION_SECRET' && binding?.type === 'secret_text',
)

if (configured) {
  console.log('Admin session signing secret is configured.')
  process.exit(0)
}

// Bootstrap exactly once when the dedicated binding is absent. The random
// value is piped to Wrangler over stdin and never printed or stored in source.
const generated = randomBytes(48).toString('base64url')
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const created = spawnSync(npx, [
  'wrangler', 'secret', 'put', 'ADMIN_SESSION_SECRET',
  '--config', 'wrangler.toml',
], {
  cwd: process.cwd(),
  env: process.env,
  encoding: 'utf8',
  input: `${generated}\n`,
  maxBuffer: 1024 * 1024,
})

if (created.status !== 0) {
  console.error('Could not create the Otya Admin session signing secret.')
  if (created.stderr?.trim()) console.error(created.stderr.trim())
  process.exit(1)
}

console.log('Admin session signing secret was securely bootstrapped.')
