import { CONVERSATION_TONE } from './conversation-tone.mjs'
import { coreRequest } from './core-client.mjs'
import { routeTechnicalTask } from './technical-team.mjs'
import { gmailStatus, listGmailMessages } from './gmail-connector.mjs'
import { controlPlaneStatus } from './control-plane.mjs'
import { callOtyaInternalMcpTool } from './internal-mcp-client.mjs'
import {
  appendMessage,
  listConversations,
  newConversation,
  readConversation,
  getOrCreateConversation,
  archiveConversation,
} from './conversations.mjs'

const DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
const OEND_URL = 'https://otya.site'

const clean = (v, max = 5000) => String(v ?? '')
  .replace(/[\u0000-\u001f]/g, ' ')
  .trim()
  .slice(0, max)
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  },
})
const aiText = (r) => typeof r?.response === 'string'
  ? r.response
  : (typeof r?.choices?.[0]?.message?.content === 'string' ? r.choices[0].message.content : '')
const parse = (s) => {
  try {
    const m = String(s || '').match(/\{[\s\S]*\}/)
    return m ? JSON.parse(m[0]) : null
  } catch {
    return null
  }
}

function internalAuthorized(request, env) {
  return Boolean(env.INTERNAL_SECRET)
    && (request.headers.get('X-OTYA-Internal-Secret') || '') === env.INTERNAL_SECRET
}

async function runAi(env, messages) {
  if (!env.AI?.run) throw new Error('AI binding unavailable')
  return clean(aiText(await env.AI.run(env.OTYA_AI_MODEL || DEFAULT_MODEL, { messages })), 12000)
}

async function telegramCoreStatus() {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 3500)
  try {
    const response = await fetch(`${OEND_URL}/api/telegram/status`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    const data = await response.json().catch(() => ({}))
    const configured = data?.webhook_configured === true
    return {
      reachable: response.status === 200 || response.status === 503,
      configured,
      connected: response.ok && data?.ok === true && configured,
    }
  } catch {
    return { reachable: false, configured: false, connected: false }
  } finally {
    clearTimeout(timeout)
  }
}

async function sharedEmailGatewayReady(env) {
  const value = env.OTYA_O_MAIL_SERVICE_TOKEN
  let token = ''
  if (typeof value === 'string') token = value
  else if (value && typeof value.get === 'function') {
    try { token = String(await value.get() || '') } catch {}
  }
  return Boolean(env.AUTH?.fetch && token.length >= 32)
}

async function pluginRegistry(env) {
  const [gmail, control, telegram] = await Promise.all([
    gmailStatus(env),
    controlPlaneStatus(env),
    telegramCoreStatus(),
  ])
  const firebase = control.firebase_remote_config
  const emailGatewayReady = await sharedEmailGatewayReady(env)

  return [
    {
      id: 'resend',
      name: 'Shared email gateway (Resend via OID)',
      category: 'Email',
      status: emailGatewayReady ? 'ready_to_connect' : 'setup_required',
      capabilities: ['transactional email via OID', 'outbound support replies', 'operational alerts'],
      write: true,
      setup_hint: emailGatewayReady
        ? 'O can reach the private OID gateway. Resend credentials remain owned by OID; provider acceptance is verified there.'
        : 'Configure the same high-entropy OTYA_O_MAIL_SERVICE_TOKEN on O and OID. Do not add a direct RESEND_API_KEY to O.'
    },
    {
      id: 'telegram',
      name: 'Telegram',
      category: 'Messaging',
      status: telegram.connected ? 'connected' : telegram.configured ? 'degraded' : 'setup_required',
      capabilities: ['same OTYA AI', 'private support', 'server conversation memory', 'official channel publishing'],
      write: true,
      setup_hint: telegram.connected
        ? 'Healthy through the canonical OEnd webhook and O readiness path.'
        : telegram.reachable
          ? 'OEnd is reachable, but the Telegram webhook or live O dependency needs attention.'
          : 'Telegram transport is owned by OEnd; check the OEnd runtime rather than adding bot credentials to O.',
    },
    {
      id: 'otya',
      name: 'OTYA',
      category: 'Product',
      status: env.DB && env.KV ? 'connected' : 'degraded',
      capabilities: ['feedback', 'crashes', 'releases', 'users', 'devices', 'usage signals', 'AI queue'],
      write: false,
    },
    {
      id: 'o-knowledge',
      name: 'OTYA Knowledge',
      category: 'Knowledge',
      status: env.AI_SEARCH?.search
        ? env.AI_SEARCH_STATUS === 'paused_pending_provider_review' ? 'degraded' : 'connected'
        : 'setup_required',
      capabilities: ['private product knowledge search', 'docs retrieval', 'release/support context'],
      write: false,
      setup_hint: env.AI_SEARCH_STATUS === 'paused_pending_provider_review'
        ? 'Cloudflare has paused the existing private AI Search instance pending content-signal review. Search remains unavailable; do not index, recreate or re-enable it until Cloudflare clears the restriction.'
        : 'Bound directly to the approved private Cloudflare AI Search instance. No public search endpoint is exposed.',
    },
    {
      id: 'firebase-remote-config',
      name: 'Firebase Remote Config',
      category: 'Mobile services',
      status: !firebase.configured
        ? 'setup_required'
        : firebase.synced
          ? 'connected'
          : 'degraded',
      capabilities: [
        'client experiment configuration',
        'versioned Remote Config templates',
        'Cloudflare fallback delivery',
      ],
      write: false,
      setup_hint: firebase.configured
        ? `Client source: ${firebase.client_source}.`
        : 'Uses the existing Firebase service account through OTYA Store; no Firebase credential is exposed to AI.',
    },
    {
      id: 'gmail',
      name: 'Gmail',
      category: 'Email',
      status: gmail.connected ? 'connected' : gmail.configured ? 'ready_to_connect' : 'setup_required',
      capabilities: ['support inbox', 'read mailbox', 'search threads', 'read messages', 'send approved mail'],
      write: true,
      setup_hint: gmail.connected
        ? 'Connected through encrypted OAuth tokens.'
        : gmail.configured
          ? 'Ready for Google consent.'
          : 'Requires a Google OAuth Web client and client secret.',
    },
    {
      id: 'github',
      name: 'GitHub',
      category: 'Developer',
      status: 'available_o',
      capabilities: ['approved repository metadata', 'latest Actions workflow status'],
      write: false,
      setup_hint: 'Private O uses a separate GITHUB_READONLY_TOKEN restricted to approved repositories with Metadata Read and Actions Read. It does not expose source, logs, artifacts or write operations.',
    },
    {
      id: 'cloudflare',
      name: 'Cloudflare',
      category: 'Infrastructure',
      status: env.DB && env.KV ? 'connected' : 'degraded',
      capabilities: ['OTYA D1/KV state', 'config source health', 'queues', 'release and crash data', 'Worker inventory (metadata only)'],
      write: false,
      setup_hint: 'Otya runtime bindings remain private. Worker inventory uses a separate optional CLOUDFLARE_READONLY_API_TOKEN with Workers Metadata Read-Only permission; it never uses the deployment token.',
    },
  ]
}

async function scalar(env, sql, bindings = []) {
  if (!env.DB?.prepare) return 0
  try {
    const row = await env.DB.prepare(sql).bind(...bindings).first()
    return Number(row?.count || 0)
  } catch {
    return 0
  }
}

async function systemSnapshot(env) {
  const core = await coreRequest(env, 'operations-snapshot', { query: { window: '-7 days' } })
  const metrics = core.metrics || {}
  const ownSupportActions = await scalar(env, "SELECT COUNT(*) count FROM ai_support_audit WHERE created_at>=datetime('now','-7 days')")
  return {
    generated_at: core.generatedAt || new Date().toISOString(),
    database: Boolean(env.DB),
    kv: Boolean(env.KV),
    ai: Boolean(env.AI?.run),
    ai_search: Boolean(env.AI_SEARCH?.search),
    browser: Boolean(env.BROWSER),
    push: Boolean(env.PUSH_QUEUE?.send),
    core_data_api: Array.isArray(core.queueDelivery),
    email: await sharedEmailGatewayReady(env),
    email_transport: 'OID (shared Resend gateway)',
    direct_email_provider_key_required: false,
    control_plane: await controlPlaneStatus(env),
    feedback_7d: Number(metrics.feedback || 0),
    crashes_7d: Number(metrics.crashes || 0),
    downloads_7d: Number(metrics.downloads || 0),
    users: Number(metrics.users || 0),
    devices: Number(metrics.devices || 0),
    support_actions_7d: Number(ownSupportActions || 0),
    latest_release: core.latestRelease || null,
  }
}
async function recentFeedback(env) {
  const core = await coreRequest(env, 'feedback', { query: { limit: '20' } })
  const items = Array.isArray(core.items) ? core.items : []
  let annotations = []
  if (env.DB?.prepare) {
    try {
      const result = await env.DB.prepare('SELECT feedback_id,category,sentiment,flagged,suggested_reply,updated_at FROM ai_feedback_annotations ORDER BY updated_at DESC LIMIT 100').all()
      annotations = result.results || []
    } catch {}
  }
  const byId = new Map(annotations.map(row => [String(row.feedback_id), row]))
  return items.map(item => {
    const annotation = byId.get(String(item.id)) || {}
    return { ...item, category: annotation.category || item.category, sentiment: annotation.sentiment || null, flagged: Number(annotation.flagged || 0) === 1, suggested_reply: annotation.suggested_reply || null, description: clean(item.description, 700) }
  })
}
async function recentCrashes(env) {
  const core = await coreRequest(env, 'crashes', { query: { window: '-14 days', limit: '15' } })
  const groups = Array.isArray(core.groups) ? core.groups : []
  let annotations = []
  if (env.DB?.prepare) {
    try {
      const result = await env.DB.prepare('SELECT crash_id,group_id,summary,updated_at FROM ai_crash_annotations ORDER BY updated_at DESC LIMIT 100').all()
      annotations = result.results || []
    } catch {}
  }
  const byId = new Map(annotations.map(row => [String(row.crash_id), row]))
  return groups.map(group => {
    const annotation = byId.get(String(group.sample_id)) || {}
    return { ...group, summary: annotation.summary || null }
  })
}
async function recentReleases(env) {
  const core = await coreRequest(env, 'releases', { query: { limit: '8' } })
  return (Array.isArray(core.releases) ? core.releases : []).map(x => ({ ...x, changelog: clean(x.changelog, 1000) }))
}
async function supportInbox(env, limit = 12) {
  const gmail = await gmailStatus(env)
  if (!gmail.connected) return []
  const rows = await listGmailMessages(env, 'to:{support@otya.site support@petersmartlink.com} in:inbox', Math.max(1, Math.min(limit, 20)))
  return rows.map((x) => ({
    id: x.id,
    from: clean(x.from, 300),
    subject: clean(x.subject, 300),
    created_at: x.date,
    provider: 'gmail',
  }))
}

async function supportAudit(env) {
  if (!env.DB?.prepare) return []
  try {
    const { results = [] } = await env.DB.prepare(
      'SELECT action,risk,subject,sender_email,created_at FROM ai_support_audit ORDER BY id DESC LIMIT 25',
    ).all()
    return results
  } catch {
    return []
  }
}

async function knowledgeSearch(env, query) {
  const text = clean(query, 1800)
  if (!text) return { available: true, chunks: [] }
  if (!env.AI_SEARCH?.search) {
    return { available: false, chunks: [], reason: 'AI Search binding unavailable' }
  }
  try {
    const result = await env.AI_SEARCH.search({
      messages: [{ role: 'user', content: text }],
      ai_search_options: {
        retrieval: { max_num_results: 5 },
      },
    })
    const chunks = Array.isArray(result?.chunks) ? result.chunks.slice(0, 5) : []
    return {
      available: true,
      chunks: chunks.map((chunk) => ({
        text: clean(chunk?.text ?? chunk?.content ?? chunk?.page_content, 2200),
        filename: clean(chunk?.filename ?? chunk?.metadata?.filename, 240),
        source: clean(chunk?.source ?? chunk?.metadata?.source ?? chunk?.metadata?.url, 500),
        score: Number.isFinite(Number(chunk?.score)) ? Number(chunk.score) : null,
      })).filter((chunk) => chunk.text),
    }
  } catch (error) {
    console.error('[ai-console] knowledge search failed:', error?.message)
    return { available: false, chunks: [], reason: 'OTYA knowledge search is temporarily unavailable' }
  }
}

async function operationalReport(env) {
  const [status, plugins, feedback, crashes, releases, support, audit] = await Promise.all([
    systemSnapshot(env),
    pluginRegistry(env),
    recentFeedback(env),
    recentCrashes(env),
    recentReleases(env),
    supportInbox(env, 10),
    supportAudit(env),
  ])
  return { status, plugins, feedback, crashes, releases, support, audit }
}

async function routeTool(env, message) {
  const tools = [
    'none',
    'system_status',
    'config_status',
    'plugins',
    'feedback_summary',
    'crash_summary',
    'release_summary',
    'support_inbox',
    'support_audit',
    'knowledge_search',
    'firebase_remote_config',
    'google_cloud_project',
    'cloudflare_workers',
    'github_repository',
    'egosms_readiness',
    'full_report',
  ]
  const prompt = 'Choose at most one read-only OTYA admin tool that materially helps answer the user. Tools: '
    + tools.join(', ')
    + '. Use knowledge_search for Otya design and documentation questions. Use config_status for Firebase control-plane ownership and sync. Use firebase_remote_config for live read-only Firebase Remote Config template metadata. Use google_cloud_project for read-only Google Cloud project metadata. Use cloudflare_workers for the read-only Cloudflare Worker inventory. Use egosms_readiness for read-only SMS provider and wallet readiness categories. Use github_repository for one repository metadata and latest CI summary; select only an exact repository from this allowlist: OtyaHQ/OEnd, OtyaHQ/O, OtyaHQ/Omy, OtyaHQ/OPoint, OtyaHQ/OHub, OtyaHQ/OWeb, OtyaHQ/.github. Return the selected repository as a separate "repository" field. If the user does not name a repository, choose OtyaHQ/OEnd. Never select a write, deployment, IAM, credential, secret-management, or arbitrary API action. Use full_report for overall operational reports and support_inbox for unread/recent support email. Use none for ordinary conversation, writing or planning. Return JSON only: {"tool":"name","reason":"brief","repository":"OtyaHQ/OEnd"}.\nUser: '
    + clean(message, 1800)
  const routed = parse(await runAi(env, [
    { role: 'system', content: 'You are a conservative private admin tool router. Never choose a write action.' },
    { role: 'user', content: prompt },
  ])) || {}
  if (!tools.includes(routed.tool)) return { tool: 'none', reason: 'No safe tool selected.' }
  const safeRoute = { tool: routed.tool, reason: clean(routed.reason || 'Selected a read-only tool.', 180) }
  if (routed.tool === 'github_repository') {
    const allowed = ['OtyaHQ/OEnd', 'OtyaHQ/O', 'OtyaHQ/Omy', 'OtyaHQ/OPoint', 'OtyaHQ/OHub', 'OtyaHQ/OWeb', 'OtyaHQ/.github']
    safeRoute.repository = allowed.includes(routed.repository) ? routed.repository : 'OtyaHQ/OEnd'
  }
  return safeRoute
}

async function toolData(env, tool, message = '', repository = 'OtyaHQ/OEnd') {
  if (tool === 'plugins') return { plugins: await pluginRegistry(env) }
  if (tool === 'system_status') return { status: await systemSnapshot(env) }
  if (tool === 'config_status') {
    let firebase
    try { firebase = await callOtyaInternalMcpTool(env, 'otya_firebase_remote_config_summary') }
    catch (error) { firebase = { status: 'unavailable', error: clean(error?.message, 180) } }
    return { control_plane: await controlPlaneStatus(env), firebase_remote_config: firebase }
  }
  if (tool === 'firebase_remote_config') {
    try { return { firebase_remote_config: await callOtyaInternalMcpTool(env, 'otya_firebase_remote_config_summary') } }
    catch (error) { return { firebase_remote_config: { status: 'unavailable', error: clean(error?.message, 180) } } }
  }
  if (tool === 'google_cloud_project') {
    try { return { google_cloud_project: await callOtyaInternalMcpTool(env, 'otya_google_cloud_project_summary') } }
    catch (error) { return { google_cloud_project: { status: 'unavailable', error: clean(error?.message, 180) } } }
  }
  if (tool === 'cloudflare_workers') {
    try { return { cloudflare_workers: await callOtyaInternalMcpTool(env, 'otya_cloudflare_workers_summary') } }
    catch (error) { return { cloudflare_workers: { status: 'unavailable', error: clean(error?.message, 180) } } }
  }
  if (tool === 'github_repository') {
    try { return { github_repository: await callOtyaInternalMcpTool(env, 'otya_github_repository_summary', { repository }) } }
    catch (error) { return { github_repository: { status: 'unavailable', repository, error: clean(error?.message, 180) } } }
  }
  if (tool === 'egosms_readiness') {
    try { return { egosms: await callOtyaInternalMcpTool(env, 'otya_egosms_readiness') } }
    catch { return { egosms: { status: 'unavailable' } } }
  }
  if (tool === 'feedback_summary') return { feedback: await recentFeedback(env) }
  if (tool === 'crash_summary') return { crashes: await recentCrashes(env) }
  if (tool === 'release_summary') return { releases: await recentReleases(env) }
  if (tool === 'support_inbox') return { emails: await supportInbox(env, 15) }
  if (tool === 'support_audit') return { audit: await supportAudit(env) }
  if (tool === 'knowledge_search') return { knowledge: await knowledgeSearch(env, message) }
  if (tool === 'full_report') return operationalReport(env)
  return null
}

const ownerType = 'admin'
const ownerKey = 'primary'

async function chat(env, body) {
  const message = clean(body?.message, 4000)
  if (!message) throw new Error('message is required')

  const conv = await getOrCreateConversation(env, {
    ownerType,
    ownerKey,
    conversationId: clean(body?.conversation_id, 80),
  })
  const existing = await readConversation(env, {
    ownerType,
    ownerKey,
    conversationId: conv.id,
    limit: 28,
  })
  const history = (existing?.messages || []).map((x) => ({
    role: x.role,
    content: clean(x.content, 4000),
  }))
  const specialist = routeTechnicalTask(message)
  const route = await routeTool(env, message)
  const data = route.tool === 'none' ? null : await toolData(env, route.tool, message, route.repository)
  const system = `${CONVERSATION_TONE} You are the private Otya owner assistant. Your current advisory specialist is ${specialist.title}. Specialist focus: ${specialist.instruction} This role selection is advisory only and grants no permissions or additional tools. Use only the existing authenticated and allowlisted capabilities. You are the private administrator assistant for Otya and its connected products. Work like an operator in a conversational interface: answer normal questions, inspect connected OTYA data and private OTYA knowledge when useful, and present reports directly in the conversation with priorities, counts, risks and recommended next actions. OTYA has one backend control plane. Firebase is a mobile-service provider behind Cloudflare: FCM handles push transport, Remote Config owns client experiment values with Cloudflare fallback, and Firebase identity is linked behind OTYA Auth. Google Cloud is a separate internal infrastructure provider. Use only the dedicated read-only internal MCP tools for Firebase Remote Config metadata, the configured Google Cloud project summary, Cloudflare Worker inventory, GitHub repository/CI summaries from the fixed allowlist, and read-only EgoSMS readiness categories. These tools never return credentials, Firebase parameter values, source code, logs, artifacts or provider secrets. Cloudflare remains the safety-config, API, database, file and OTYA-session authority. Never ask for or expose Firebase service-account JSON, Google credentials, API credentials, Worker secrets, passwords, refresh tokens or OTPs. Do not force the admin to open a dashboard when supplied tool data can answer the question. Never pretend a plugin is connected when it is not. Read operations may happen automatically. Any external write action such as sending email, push notifications, publishing Remote Config, deployments, deletion, account changes or infrastructure mutation must require an explicit approval step before execution. If the admin asks for a write action, prepare the exact proposed action and clearly state that approval is required rather than claiming it happened. Use supplied tool data faithfully and mention when data is unavailable.`
  const context = data
    ? `\nRead-only tool used: ${route.tool}\nTool data:\n${JSON.stringify(data).slice(0, 22000)}`
    : ''

  await appendMessage(env, {
    conversationId: conv.id,
    role: 'user',
    content: message,
    channel: 'console',
  })
  const answer = await runAi(env, [
    { role: 'system', content: system },
    ...history,
    { role: 'user', content: `${message}${context}` },
  ])
  await appendMessage(env, {
    conversationId: conv.id,
    role: 'assistant',
    content: answer || 'I could not produce a response.',
    channel: 'console',
  })
  return {
    conversation_id: conv.id,
    answer: answer || 'I could not produce a response.',
    specialist: { role: specialist.role, title: specialist.title, task: specialist.task, confidence: specialist.confidence },
    tool: route.tool === 'none' ? null : route.tool,
    tool_reason: route.reason,
    data,
  }
}

export async function handleConsoleAdmin(request, env) {
  if (!internalAuthorized(request, env)) return json({ error: 'Unauthorized' }, 401)
  const url = new URL(request.url)
  try {
    if (url.pathname.endsWith('/plugins') && request.method === 'GET') {
      return json({ ok: true, plugins: await pluginRegistry(env) })
    }
    if (url.pathname.endsWith('/status') && request.method === 'GET') {
      return json({ ok: true, status: await systemSnapshot(env) })
    }
    if (url.pathname.endsWith('/report') && request.method === 'GET') {
      return json({ ok: true, report: await operationalReport(env) })
    }
    if (url.pathname.endsWith('/conversations') && request.method === 'GET') {
      return json({ ok: true, conversations: await listConversations(env, { ownerType, ownerKey, limit: 40 }) })
    }
    if (url.pathname.endsWith('/conversation') && request.method === 'GET') {
      const id = url.searchParams.get('id')
      if (!id) return json({ error: 'id is required' }, 400)
      const conversation = await readConversation(env, {
        ownerType,
        ownerKey,
        conversationId: id,
        limit: 80,
      })
      return conversation
        ? json({ ok: true, conversation })
        : json({ error: 'Conversation not found' }, 404)
    }
    if (url.pathname.endsWith('/conversation/new') && request.method === 'POST') {
      return json({ ok: true, conversation: await newConversation(env, { ownerType, ownerKey }) }, 201)
    }
    if (url.pathname.endsWith('/conversation/archive') && request.method === 'POST') {
      const body = await request.json().catch(() => ({}))
      if (!body.id) return json({ error: 'id is required' }, 400)
      await archiveConversation(env, { ownerType, ownerKey, conversationId: body.id })
      return json({ ok: true })
    }
    if ((url.pathname.endsWith('/chat') || url.pathname.endsWith('/command')) && request.method === 'POST') {
      const body = await request.json().catch(() => ({}))
      return json({ ok: true, ...await chat(env, body) })
    }
    return json({ error: 'Not found' }, 404)
  } catch (error) {
    console.error('[ai-console]', error?.message)
    return json({ error: 'Console tool failed', detail: clean(error?.message, 400) }, 500)
  }
}
