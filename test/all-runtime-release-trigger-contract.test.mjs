import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')
const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')

test('scoped runtime release markers require main-branch confirmation and preserve DEPLOY-ALL', () => {
  assert.match(workflow, /github\.event_name == 'push'[\s\S]*?github\.ref == 'refs\/heads\/main'[\s\S]*?contains\(github\.event\.head_commit\.message, '\[DEPLOY-ALL\]'\)/)
  assert.ok(workflow.includes("contains(github.event.head_commit.message, '[DEPLOY-ALL]') || contains(github.event.head_commit.message, '[DEPLOY-OEND]') || contains(github.event.head_commit.message, '[DEPLOY-OMY]') || contains(github.event.head_commit.message, '[DEPLOY-O]')"))
  assert.ok(workflow.includes("contains(github.event.head_commit.message, '[DEPLOY-OEND]') && 'oend'"))
  assert.ok(workflow.includes("&& 'DEPLOY'"))
  assert.match(workflow, /contains\(github\.event\.head_commit\.message, '\[DEPLOY-O\]'\)/)
  assert.ok(workflow.includes("o) obackup=true; o=true; any_runtime=true"))
  assert.ok(workflow.includes("contains(github.event.head_commit.message, '[DEPLOY-OMY]')"))
  assert.ok(workflow.includes("obackup) obackup=true"))
  assert.ok(workflow.includes("deploy-obackup"))
  assert.match(config, /comment-only commit triggers the existing guarded \[DEPLOY-ALL\] release workflow/)
})

test('production deploy jobs remain protected by the production environment', () => {
  assert.match(workflow, /environment: production/)
  assert.match(workflow, /Authorize explicit production deploy/)
  assert.match(workflow, /production deployment requires the exact confirmation DEPLOY/)
})
