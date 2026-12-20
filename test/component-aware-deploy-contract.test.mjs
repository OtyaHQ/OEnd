import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')
const oWorkerConfig = readFileSync(new URL('../ai-worker/wrangler.toml', import.meta.url), 'utf8')
const backupConfig = readFileSync(new URL('../wrangler.obackup.toml', import.meta.url), 'utf8')
function jobBlock(name) {
  const start = workflow.indexOf('  ' + name + ':\n')
  assert.ok(start >= 0, 'job ' + name + ' must exist')
  const rest = workflow.slice(start + 1)
  const next = /\n  [a-z][a-z0-9-]*:\n/.exec(rest)
  return workflow.slice(start, next ? start + 1 + next.index : workflow.length)
}
test('full OID, O, OEnd, Opoint and Omy Play validation runs before production authorization', () => {
  const validate = jobBlock('validate')
  assert.match(validate, /npm test/)
  assert.match(validate, /npm run build/)
  assert.match(validate, /npm run typecheck/)
  assert.match(validate, /Validate auth worker/)
  assert.match(validate, /Validate O worker/)
  assert.match(validate, /Validate Opoint backend, security boundaries and dashboard build/)
  assert.match(validate, /Verify Omy Play backend source and schema contract/)
  assert.ok(jobBlock('deploy-omy').includes('ref: ${{ needs.validate.outputs.omy_play_sha }}'))
  assert.ok(workflow.indexOf('  authorize-deploy:\n') > workflow.indexOf('  validate:\n'))
})
test('superseded CI validations cancel but manual production rollouts cannot be canceled by new runs', () => {
  assert.ok(workflow.includes('group: cloudflare-${{ github.event_name }}-${{ github.ref }}'))
  assert.ok(workflow.includes("cancel-in-progress: ${{ github.event_name != 'workflow_dispatch' }}"))
  assert.match(jobBlock('authorize-deploy'), /github\.event_name == 'workflow_dispatch'/)
})

test('production authorization is explicit, main-branch-only and exact-token gated', () => {
  const authorization = jobBlock('authorize-deploy')
  assert.match(authorization, /needs: validate/)
  assert.match(authorization, /github\.event_name == 'workflow_dispatch'/)
  assert.match(authorization, /inputs\.component != 'validate-only'/)
  assert.match(authorization, /github\.ref == 'refs\/heads\/main'/)
  assert.match(authorization, /test "\$TARGET_REF" = 'refs\/heads\/main'/)
  assert.match(authorization, /test "\$CONFIRM" = 'DEPLOY'/)
  assert.match(authorization, /oid\|o\|oend\|opoint\|omy\|obackup\|all/)
})
test('runtime component selection is explicit and dependency-aware', () => {
  const plan = jobBlock('plan-deploy')
  for (const key of ['oid','o','oend','opoint','omy_play','obackup']) {
    assert.match(plan, new RegExp('^\\s*' + key + '=false$', 'm'))
    assert.ok(plan.includes(key + '=true'), key + ' must be selectable')
  }
  assert.match(plan, /case "\$COMPONENT" in/)
  assert.match(plan, /all\)[\s\S]*oid=true[\s\S]*o=true[\s\S]*oend=true[\s\S]*opoint=true[\s\S]*omy_play=true/)
  assert.ok(plan.includes('obackup) obackup=true'))
  assert.match(plan, /omy\) o=true; oend=true; omy_play=true; obackup=true; any_runtime=true/)
  assert.ok(plan.includes('obackup=true'))
  assert.ok(plan.includes('o) obackup=true; o=true; any_runtime=true'))
  assert.ok(plan.includes('oend) obackup=true; oid=true; o=true; oend=true; any_runtime=true'))
  assert.ok(plan.includes('opoint) obackup=true; oid=true; o=true; oend=true; opoint=true; any_runtime=true'))
  assert.match(plan, /any_runtime=false/)
  assert.match(plan, /any_runtime=true/)
})
test('the standalone D1 recovery selection does not trigger public runtime smoke checks', () => {
  const plan = jobBlock('plan-deploy')
  assert.ok(plan.includes('obackup) obackup=true'))
  assert.ok(plan.includes('any_runtime=false'))
})

test('the OBackup deploy is production-gated, private and unscheduled', () => {
  const backup = jobBlock('deploy-obackup')
  assert.ok(backup.includes("needs: [validate, authorize-deploy, plan-deploy]"))
  assert.ok(backup.includes("needs.plan-deploy.outputs.obackup == 'true'"))
  assert.ok(backup.includes("environment: production"))
  assert.ok(backup.includes("wrangler.obackup.toml"))
  assert.ok(backupConfig.includes("[observability.issues]\nenabled = true"))
  assert.ok(backup.includes("workers/scripts/obackup/deployments"))
  assert.ok(backup.includes("workers/scripts/obackup/subdomain"))
  assert.ok(backup.includes("workflows/obackup"))
  assert.ok(backup.includes('concurrency:{limit:1}'))
  assert.ok(backup.includes("((.result.schedules // []) | length) == 0"))
  for (const id of ['8639040c-2365-45ea-9e49-8f6228116471','0501d1c1-7f7f-4760-9486-b594bae6436f','92d2af72-bb6e-401c-8240-61a0a224ee64','06ded416-1ae9-4f28-b50a-d408317ad60c','d12834f7-eb22-4e25-99b7-c7c6ef03b342','1863a908-b89e-4787-8789-cd4a22d45417','ab157fc6-2cbb-4d46-9789-2e4392e16aea','b05595f6-260a-4720-acca-4f8b13f5c43e']) {
    assert.ok(backup.includes(id), 'must verify D1 binding ' + id)
  }
  for (const bucket of ['otya-core-backups','otya-auth-backups','otyapoint-backups']) {
    assert.ok(backup.includes(bucket), 'must verify private R2 bucket ' + bucket)
  }
  assert.ok(backup.includes('D1_BACKUP_API_TOKEN'))
})

test('O bootstraps against existing OEnd predecessor, OEnd deploys next, then O binds canonically', () => {
  const oid=jobBlock('deploy-oid'), o=jobBlock('deploy-o'), oend=jobBlock('deploy-oend'), finalO=jobBlock('deploy-o-final')
  assert.match(oid, /needs: \[validate, authorize-deploy, plan-deploy\]/)
  assert.ok(o.includes('needs: [validate, authorize-deploy, plan-deploy, deploy-oid, deploy-obackup]'))
  assert.ok(o.includes('wrangler deploy --config wrangler.toml'))
  assert.doesNotMatch(o, /service = "otya-core"/)
  assert.match(oend, /needs: \[validate, authorize-deploy, plan-deploy, deploy-oid, deploy-o, deploy-omy\]/)
  assert.match(finalO, /needs: \[validate, authorize-deploy, plan-deploy, deploy-o, deploy-oend\]/)
  assert.match(finalO, /service = "oend"/)
  assert.ok(finalO.includes("workers/scripts/o/subdomain"))
  assert.ok(finalO.includes(".result.enabled == false"))
  assert.ok(finalO.includes(".result.previews_enabled == false"))
})
test('Omy deploys before OEnd verifies its private binding and public compatibility routes', () => {
  assert.ok(jobBlock('deploy-opoint').includes('needs: [validate, authorize-deploy, plan-deploy, deploy-oid, deploy-oend]'))
  assert.ok(jobBlock('deploy-omy').includes('ref: ${{ needs.validate.outputs.omy_play_sha }}'))
  assert.ok(jobBlock('deploy-omy').includes('needs: [validate, authorize-deploy, plan-deploy, deploy-oid]'))
  const oend = jobBlock('deploy-oend')
  assert.ok(oend.includes('deploy-omy'))
  assert.ok(oend.includes('assert_service OMY_API omy'))
  assert.doesNotMatch(oend, /\/workers\/routes/, 'deployment identity must not require zone-level Worker Routes read permission')
  assert.doesNotMatch(oend, /route_payload=.*api\.otya\.site\/omy-play/, 'deployment verification must not rewrite the live compatibility route')
  const verify = jobBlock('verify-production')
  assert.ok(verify.includes('https://api.otya.site/omy-play/health'))
  assert.ok(verify.includes('https://api.otya.site/v1/omy-play/health'))
  assert.ok(verify.includes('https://api.otya.site/api/omy-play/health'))
})
test('live verification remains behind selected deployment jobs and authorization', () => {
  const verify=jobBlock('verify-production')
  assert.match(verify, /needs: \[validate, authorize-deploy, plan-deploy, deploy-oid, deploy-o, deploy-oend, deploy-o-final, deploy-opoint, deploy-omy, deploy-obackup\]/)
  assert.match(verify, /needs\.deploy-obackup\.result == 'success'/)
  assert.match(verify, /needs\.validate\.result == 'success'/)
  assert.match(verify, /needs\.authorize-deploy\.result == 'success'/)
  assert.match(verify, /needs\.plan-deploy\.outputs\.any_runtime == 'true'/)
  assert.match(config, /name = "oend"/)
})


test('Omy private hostname is verified from the Cloudflare subdomain endpoint', () => {
  const job = jobBlock('deploy-omy')
  assert.ok(job.includes('workers/scripts/omy'))
  assert.ok(job.includes('"$base/subdomain"'))
  assert.ok(job.includes('.result.enabled == false'))
  assert.ok(job.includes('.result.previews_enabled == false'))
  assert.ok(!job.includes('.result.workers_dev'))
})


test('O Worker manifest keeps standard and preview hostnames disabled at the top level', () => {
  assert.match(oWorkerConfig, /^workers_dev = false$/m)
  assert.match(oWorkerConfig, /^preview_urls = false$/m)
  assert.doesNotMatch(oWorkerConfig, /\[triggers\][\s\S]*workers_dev = false/)
})
