import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('OTYA AI Search stays a private read-only owner Console tool', () => {
  const wrangler = read('ai-worker/wrangler.toml')
  const consoleTools = read('ai-worker/src/console-tools.mjs')
  const ownerConsole = read('ai-worker/src/owner-console.mjs')
  const entry = read('ai-worker/src/scheduled-entry.mjs')

  assert.match(wrangler, /\[\[ai_search\]\][\s\S]*binding\s*=\s*"AI_SEARCH"[\s\S]*instance_name\s*=\s*"otya-knowledge"/)
  assert.match(wrangler, /AI_SEARCH_STATUS = "paused_pending_provider_review"/)
  assert.match(consoleTools, /env\.AI_SEARCH_STATUS === 'paused_pending_provider_review' \? 'degraded' : 'connected'/)
  assert.match(consoleTools, /Cloudflare has paused the existing private AI Search instance pending content-signal review/)
  assert.match(consoleTools, /async function knowledgeSearch\(env, query\)/)
  assert.match(consoleTools, /env\.AI_SEARCH\.search\(/)
  assert.match(consoleTools, /'knowledge_search'/)
  assert.match(consoleTools, /No public search endpoint is exposed/)

  // The owner wrapper retains approval-gated write orchestration. Requests
  // cross the private OEnd -> OID gateway before they reach a per-owner DO.
  const ownerRuntime = read('ai-worker/src/owner-agent.mjs')
  const ownerRuntimeState = read('ai-worker/src/owner-agent-state.mjs')
  assert.match(ownerConsole, /handleConsoleAdmin\(request, env\)/)
  assert.match(entry, /ownerAgentFetch\(request,runtimeEnv\)/)
  assert.match(entry, /export \{ OtyaOwnerAgent \} from '\.\/owner-agent\.mjs'/)
  assert.match(wrangler, /name = "OWNER_AGENT"[\s\S]*class_name = "OtyaOwnerAgent"/)
  assert.match(wrangler, /\[exports\.OtyaOwnerAgent\][\s\S]*storage = "sqlite"/)
  assert.match(ownerRuntime, /isOwnerAgentAuthorized\(request, this\.env\.INTERNAL_SECRET\)/)
  assert.match(ownerRuntime, /handleOwnerConsole\(request, this\.env\)/)
  assert.match(ownerRuntimeState, /CHAT_REQUEST_LIMIT = 30/)
  assert.match(ownerRuntimeState, /one-instance-per-owner/)
  assert.doesNotMatch(entry, /\/api\/ai\/search/)
})
