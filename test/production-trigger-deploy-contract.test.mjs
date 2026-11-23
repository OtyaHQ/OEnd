import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
const oendDeploy = workflow.slice(workflow.indexOf('  deploy-oend:'), workflow.indexOf('  deploy-o-final:'))

test('OEnd deployment applies configured triggers after OpenNext uploads the Worker', () => {
  assert.match(oendDeploy, /npm run deploy[\s\S]*?npx wrangler triggers deploy --config wrangler\.toml/)
  assert.match(oendDeploy, /workers\/scripts\/oend\/schedules/)
  assert.match(oendDeploy, /\[\.result\.schedules\[\]\.cron\] \| sort/)
  assert.ok(oendDeploy.includes('*/5 * * * *'))
  assert.ok(oendDeploy.includes('0 * * * *'))
})
