import test from 'node:test'
import assert from 'node:assert/strict'
import { hasSourceUrl } from './support/source-urls.mjs'
import { readFileSync } from 'node:fs'
const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
function jobBlock(name) {
  const start = workflow.indexOf('  ' + name + ':\n')
  assert.ok(start >= 0, 'job ' + name + ' must exist')
  const rest = workflow.slice(start + 1)
  const next = /\n  [a-z][a-z0-9-]*:\n/.exec(rest)
  return workflow.slice(start, next ? start + 1 + next.index : workflow.length)
}
test('production workflow defaults to validation-only and requires exact DEPLOY confirmation', () => {
  assert.match(workflow, /workflow_dispatch:/)
  assert.match(workflow, /default: 'validate-only'/)
  assert.match(workflow, /Type DEPLOY to authorize the selected production release/)
  const authorize = jobBlock('authorize-deploy')
  assert.match(authorize, /needs: validate/)
  assert.match(authorize, /test "\$TARGET_REF" = 'refs\/heads\/main'/)
  assert.match(authorize, /test "\$CONFIRM" = 'DEPLOY'/)
  assert.match(authorize, /case "\$COMPONENT" in/)
})
test('only canonical production component names may be selected', () => {
  const authorize = jobBlock('authorize-deploy')
  assert.match(authorize, /oid\|o\|oend\|opoint\|obackup\|all/)
  const plan = jobBlock('plan-deploy')
  for (const name of ['oid','o','oend','opoint','obackup']) {
    assert.match(plan, new RegExp('^\\s*' + name + '=false$', 'm'))
    assert.ok(plan.includes(name + '=true'))
  }
})
test('every live deployment job requires main, validation, authorization and plan', () => {
  for (const name of ['deploy-oid','deploy-o','deploy-oend','deploy-o-final','deploy-opoint','deploy-obackup','verify-production']) {
    const block=jobBlock(name)
    assert.match(block,/github\.ref == 'refs\/heads\/main'/,name)
    assert.match(block,/needs\.validate\.result == 'success'/,name)
    assert.match(block,/needs\.authorize-deploy\.result == 'success'/,name)
    assert.match(block,/needs\.plan-deploy\.result == 'success'/,name)
  }
})
test('the OBackup is protected by production approval and stays private', () => {
  const backup=jobBlock('deploy-obackup')
  assert.ok(backup.includes("github.ref == 'refs/heads/main'"))
  assert.ok(backup.includes("needs.validate.result == 'success'"))
  assert.ok(backup.includes("needs.authorize-deploy.result == 'success'"))
  assert.ok(backup.includes("needs.plan-deploy.result == 'success'"))
  assert.ok(backup.includes("environment: production"))
  assert.ok(backup.includes("workers/scripts/obackup/subdomain"))
  assert.ok(backup.includes("workers/domains?service=obackup"))
  assert.ok(backup.includes("((.result.schedules // []) | length) == 0"))
})

test('dependent products cannot deploy before their shared services', () => {
  assert.ok(jobBlock('deploy-o').includes('needs: [validate, authorize-deploy, plan-deploy, deploy-oid, deploy-obackup]'))
  assert.match(jobBlock('deploy-oend'),/needs: \[validate, authorize-deploy, plan-deploy, deploy-oid, deploy-o\]/)
  assert.match(jobBlock('deploy-o-final'),/needs: \[validate, authorize-deploy, plan-deploy, deploy-o, deploy-oend\]/)
  assert.match(jobBlock('deploy-opoint'),/deploy-oid, deploy-oend/)
  assert.doesNotMatch(workflow, /deploy-omy:/)
})


test('production cutover verifies canonical Worker bindings and host ownership', () => {
  const oid = jobBlock('deploy-oid')
  const oend = jobBlock('deploy-oend')
  const oFinal = jobBlock('deploy-o-final')
  const opoint = jobBlock('deploy-opoint')
  const verify = jobBlock('verify-production')
  assert.ok(verify.includes('bash scripts/verify-production-smoke.sh'))
  const smoke = readFileSync(new URL('../scripts/verify-production-smoke.sh', import.meta.url), 'utf8')

  assert.match(oid, /workers\/scripts\/oid\/settings/)
  assert.match(oid, /database_id == "0501d1c1-7f7f-4760-9486-b594bae6436f"/)
  assert.match(oend, /workers\/scripts\/oend\/settings/)
  assert.match(oend, /assert_service AUTH oid/)
  assert.match(oend, /assert_service AI_SUPPORT o/)
  assert.match(oend, /assert_service OPOINT_API opoint/)
  assert.match(oend, /\.name != "OMY_API"/)
  assert.match(oend, /workers\/domains/)
  for (const host of ['otya.site','www.otya.site','docs.otya.site','status.otya.site','space.otya.site','api.otya.site']) {
    assert.ok(oend.includes(host), 'must verify ' + host)
  }
  assert.match(oFinal, /service == "oend"/)
  assert.match(oFinal, /service == "oid"/)
  assert.match(opoint, /service == "oid"/)
  assert.ok(hasSourceUrl(smoke, 'https://api.otya.site/api/omy-play/health'))
  assert.ok(hasSourceUrl(smoke, 'https://api.otya.site/omy-play/health'))
  assert.ok(hasSourceUrl(smoke, 'https://api.otya.site/omy-play/latest'))
  assert.ok(hasSourceUrl(smoke, 'https://otya.site/api/omy-play/latest'))
  assert.ok(hasSourceUrl(smoke, 'https://api.otya.site/api/opoint/v1/products'))
  assert.ok(hasSourceUrl(smoke, 'https://otya.site/api/security/turnstile/config'))
  assert.match(oend, /TURNSTILE_SITE_KEY/)
  assert.match(oend, /TURNSTILE_SECRET_KEY/)
  assert.ok(oend.includes('workflows/oend-release'))
  assert.ok(oend.includes('class_name:"OtyaReleaseWorkflow"'))
  assert.ok(oend.includes('script_name:"oend"'))
  assert.match(oend, /oend-push-dlq/)
})
