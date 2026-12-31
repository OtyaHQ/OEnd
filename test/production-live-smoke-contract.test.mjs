import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8')
const script=read('scripts/verify-production-smoke.sh')
const deploy=read('.github/workflows/deploy.yml')
const verify=read('.github/workflows/verify-production-smoke.yml')

test('generic customer download is an exact temporary redirect, while old API paths stay retired',()=>{
  assert.ok(script.includes('assert_redirect "https://otya.site/download" "/apps/" 302'))
  assert.ok(script.includes('assert_redirect "https://otya.site/download/" "/apps/" 302'))
  assert.ok(script.includes('check "https://otya.site/apps/" "^200$"'))
  assert.ok(script.includes('check "https://api.otya.site/download" "^410$"'))
  assert.ok(script.includes('check "https://otya.site/download?legacy=1" "^410$"'))
  assert.ok(script.includes('check "https://api.otya.site/v1/omy-play/health" "^410$"'))
  assert.ok(script.includes('local expected_status="${3:-308}"'))
  assert.ok(script.includes('grep -Fxqi "location: https://otya.site$expected_path"'))
})
test('one shared public probe runs after authorized deployment and independently without access to secrets',()=>{
  assert.ok(deploy.includes('run: bash scripts/verify-production-smoke.sh'))
  assert.ok(verify.includes('run: bash scripts/verify-production-smoke.sh'))
  assert.match(verify,/permissions:\s*contents: read/)
  assert.ok(verify.includes('persist-credentials: false'))
  assert.doesNotMatch(verify,/secrets\.|wrangler deploy|contents: write|id-token: write|pull_request_target/)
  assert.doesNotMatch(script,/wrangler|gh api|Authorization:|secrets\./)
})

test('independent probes use explicit deployed baseline; an authorized OEnd deployment requires 410',()=>{
  assert.ok(script.includes('case "${OTYA_VERIFY_RETIRED_MEDIA_V1:-false}" in'))
  assert.match(script,/true\)[\s\S]*?check "https:\/\/otya\.site\/download\/omy-play" "\^410\$"/)
  assert.match(script,/false\)[\s\S]*?check "https:\/\/otya\.site\/download\/omy-play" "\^200\$"/)
  assert.ok(deploy.includes("needs.deploy-oend.result == 'success' && 'true' || vars.OTYA_V1_MEDIA_RETIREMENT_DEPLOYED || 'false'"))
  assert.ok(verify.includes("vars.OTYA_V1_MEDIA_RETIREMENT_DEPLOYED || 'false'"))
})
