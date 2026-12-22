import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')

test('pushes and pull requests validate but only explicit manual dispatch can authorize production', () => {
  const authorize = workflow.slice(workflow.indexOf('  authorize-deploy:\n'), workflow.indexOf('  plan-deploy:\n'))
  const plan = workflow.slice(workflow.indexOf('  plan-deploy:\n'), workflow.indexOf('  deploy-oid:\n'))
  for (const job of [authorize, plan]) {
    assert.match(job, /github\.event_name == 'workflow_dispatch'/)
    assert.match(job, /github\.ref == 'refs\/heads\/main'/)
    assert.match(job, /inputs\.component != 'validate-only'/)
    assert.doesNotMatch(job, /github\.event_name == 'push'|head_commit|DEPLOY-ALL|DEPLOY-OEND|DEPLOY-OMY/)
  }
  assert.ok(authorize.includes('COMPONENT: ${{ inputs.component }}'))
  assert.ok(authorize.includes('CONFIRM: ${{ inputs.confirm }}'))
  assert.ok(authorize.includes("needs.validate.outputs.cross_repo_ready == 'true'"))
  assert.ok(plan.includes('needs: [validate, authorize-deploy]'))
  assert.ok(plan.includes('o) obackup=true; o=true; any_runtime=true'))
  assert.ok(plan.includes('obackup) obackup=true'))
  assert.match(config, /manual workflow with explicit DEPLOY confirmation/)
  assert.doesNotMatch(workflow, /github\.event\.head_commit\.message/)
})

test('production deploy jobs remain protected by the production environment', () => {
  assert.match(workflow, /environment: production/)
  assert.match(workflow, /Authorize explicit production deploy/)
  assert.match(workflow, /production deployment requires the exact confirmation DEPLOY/)
})
