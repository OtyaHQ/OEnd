import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const deploy = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
test('OEnd release deployment accepts a dedicated optional distribution credential via stdin', () => {
  const step = deploy.split('      - name: Build and deploy OEnd')[1].split('      - name: Verify OEnd owns canonical public hosts')[0]
  assert.ok(step.includes('FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON: ${{ secrets.FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON }}'))
  assert.ok(step.includes('if [ -n "${FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON:-}" ]; then printf \'%s\' "$FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON" | npx wrangler secret put FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON; fi'))
  assert.ok(step.includes('npm run deploy'))
  assert.doesNotMatch(step, /(?:echo|secret delete).*FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON/)
})
