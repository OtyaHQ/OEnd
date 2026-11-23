import aiWorker from './index.mjs'
import { coreRequest } from './core-client.mjs'
import { handleSupportEmailAdmin } from './support-email.mjs'
import { gmailStatus, handleGmailConnector, listGmailMessages } from './gmail-connector.mjs'
import { handleOwnerActions } from './owner-actions.mjs'
import { sendOtyaOwnerReport } from './oid-mail-client.mjs'
import { ownerAgentFetch } from './owner-agent.mjs'

const FAST_MODEL='@cf/meta/llama-3.1-8b-instruct-fast'
const MAX_CHURN_SIGNALS=50
const DAILY_D1_BACKUP_TARGETS=[
  ['otya-end-db','oend'],
  ['otya-id-db','oid'],
  ['o-prod-db','o'],
  ['opoint-prod-db','opoint'],
  ['omy-prod-db','omy'],
  ['omy-play-prod-db','legacy-omy'],
  ['otya-store-db','legacy-core'],
  ['otya-auth-db','legacy-auth'],
]
const output=r=>typeof r?.response==='string'?r.response.trim():''
const clean=(v,max=2000)=>String(v??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max)
const crashEmailDetail=(v,max=420)=>clean(v,max)
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[redacted-email]')
  .replace(/\b(?:sk-|re_|ghp_|github_pat_)[A-Za-z0-9._-]{12,}\b/g,'[redacted-token]')
  .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,'[redacted-jwt]')
  .replace(/([?&](?:token|key|secret|code)=)[^&\s]+/gi,'$1[redacted]')
  .replace(/\/storage\/emulated\/\d+\/[^\s]+/g,'[redacted-device-path]')

/**
 * Every Workers AI request from the O Worker is routed through the
 * single production AI Gateway. Call sites keep using env.AI.run(), while this
 * wrapper injects the private gateway ID and disables response caching so
 * conversational/support content is never served from an inference cache.
 * Prompt/response logging remains a gateway-side privacy setting and stays off
 * unless the owner explicitly changes that policy in Cloudflare.
 */
function withAiGateway(env){
  const ai=env.AI
  const gatewayId=String(env.AI_GATEWAY_ID||'').trim()
  if(!ai?.run||!gatewayId)return env
  return{
    ...env,
    AI:{
      run(model,input,options={}){
        const priorGateway=options?.gateway&&typeof options.gateway==='object'
          ? options.gateway
          : {}
        return ai.run(model,input,{
          ...options,
          gateway:{...priorGateway,id:gatewayId,skipCache:true},
        })
      },
    },
  }
}

async function resolveSecretStoreValue(value){
  if(typeof value==='string')return value
  if(!value||typeof value.get!=='function')return ''
  try{const secret=await value.get();return typeof secret==='string'?secret:''}catch{return ''}
}
async function email(env,subject,text,idempotencyKey){
  const result=await sendOtyaOwnerReport(env,{
    subject:clean(subject,180),
    text:clean(text,12000),
    idempotencyKey,
  })
  return result.emailId
}
async function supportInbox(env,limit=8){
  if(!(await gmailStatus(env)).connected)return[]
  try{
    const messages=await listGmailMessages(env,'to:{support@otya.site support@petersmartlink.com} in:inbox',Math.max(1,Math.min(limit,20)))
    return messages.map(x=>({from:clean(x.from,180),subject:clean(x.subject,220),created_at:x.date,provider:'gmail'}))
  }catch{return[]}
}

async function operationsSnapshot(env,window='-24 hours'){
  const core=await coreRequest(env,'operations-snapshot',{query:{window}})
  let supportActions=0
  try{const row=await env.DB.prepare("SELECT COUNT(*) AS count FROM ai_support_audit WHERE created_at>=datetime('now', ?1)").bind(window).first();supportActions=Number(row?.count||0)}catch{}
  const metrics=core.metrics||{}
  const mailToken=await resolveSecretStoreValue(env.OTYA_O_MAIL_SERVICE_TOKEN)
  return{
    generated_at:core.generatedAt||new Date().toISOString(),
    services:{private_database:Boolean(env.DB),private_kv:Boolean(env.KV),ai:Boolean(env.AI?.run),email:Boolean(env.AUTH?.fetch&&mailToken.length>=32),core_data_api:Array.isArray(core.queueDelivery)},
    users:Number(metrics.users||0),devices:Number(metrics.devices||0),active_devices:Number(metrics.activeDevices24h||0),
    downloads:Number(metrics.downloads||0),crashes:Number(metrics.crashes||0),feedback:Number(metrics.feedback||0),
    support_actions:supportActions,queue_delivery_failures:Number(metrics.failedQueueEvents||0),
    queue_delivery:Array.isArray(core.queueDelivery)?core.queueDelivery:[],latest_release:core.latestRelease||null,
    crash_groups:Array.isArray(core.crashGroups)?core.crashGroups:[],feedback_items:Array.isArray(core.feedbackItems)?core.feedbackItems:[],
    recent_support:await supportInbox(env,8),
  }
}
async function summarize(env,snapshot,kind){
  if(!env.AI?.run)return''
  const system=kind==='weekly'
    ? 'You are the private operations analyst for Otya. Produce a concise executive weekly review for the owner. Use only supplied data. Structure: Executive summary, Product health, Delivery health, Support/customer signals, Risks, Recommended actions. Treat queue delivery failures as operational risks and distinguish transient failures from permanent failures. Prioritize facts and action; do not use hype.'
    : 'You are the private operations analyst for Otya. Produce a concise morning operations brief for the owner. Use only supplied data. Structure: Needs attention, Health, Delivery health, Customer/support signals, Release, Today. Treat queue delivery failures as operational risks and distinguish transient failures from permanent failures. If nothing is urgent, say so clearly. Do not invent facts.'
  try{return output(await env.AI.run(kind==='weekly'?(env.OTYA_AI_MODEL||FAST_MODEL):(env.OTYA_REPORT_MODEL||FAST_MODEL),{messages:[{role:'system',content:system},{role:'user',content:JSON.stringify(snapshot).slice(0,24000)}]}))}catch{return''}
}

function rawFallback(snapshot){
  return [
    `Users: ${snapshot.users}`,
    `Devices: ${snapshot.devices}`,
    `Active devices: ${snapshot.active_devices}`,
    `Downloads: ${snapshot.downloads}`,
    `Crashes: ${snapshot.crashes}`,
    `Push delivery failures: ${snapshot.queue_delivery_failures}`,
    `Feedback: ${snapshot.feedback}`,
    `Support actions: ${snapshot.support_actions}`,
    `Latest release: ${snapshot.latest_release?.version||snapshot.latest_release?.tag||'unknown'}`,
  ].join('\n')
}

function kampalaDateKey(timestamp){
  const parts=new Intl.DateTimeFormat('en-CA',{
    timeZone:'Africa/Kampala',year:'numeric',month:'2-digit',day:'2-digit',
  }).formatToParts(new Date(timestamp))
  const values=Object.fromEntries(parts.map(part=>[part.type,part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

async function daily(env,scheduledTime=Date.now()){
  const dateKey=kampalaDateKey(scheduledTime)
  const snapshot=await operationsSnapshot(env,'-24 hours')
  snapshot.generated_at=new Date(scheduledTime).toISOString()
  const summary=await summarize(env,snapshot,'daily')
  const date=new Intl.DateTimeFormat('en-UG',{timeZone:'Africa/Kampala',dateStyle:'medium'}).format(new Date(scheduledTime))
  await email(
    env,
    `Otya · Morning operations · ${date}`,
    [summary||rawFallback(snapshot),'',`Generated ${snapshot.generated_at}`].join('\n'),
    `o/daily-operations/${dateKey}`,
  )
}

async function weekly(env,scheduledTime=Date.now()){
  const dateKey=kampalaDateKey(scheduledTime)
  const snapshot=await operationsSnapshot(env,'-7 days')
  snapshot.generated_at=new Date(scheduledTime).toISOString()
  const summary=await summarize(env,snapshot,'weekly')
  const date=new Intl.DateTimeFormat('en-UG',{timeZone:'Africa/Kampala',dateStyle:'medium'}).format(new Date(scheduledTime))
  await email(
    env,
    `Otya · Weekly review · ${date}`,
    [summary||rawFallback(snapshot),'',`Generated ${snapshot.generated_at}`].join('\n'),
    `o/weekly-operations/${dateKey}`,
  )
}

async function urgent(env,scheduledTime=Date.now()){
  const core=await coreRequest(env,'crashes',{query:{window:'-1 hour',limit:'6'}})
  const crashes=Math.max(0,Number(core.count||0))
  const threshold=Math.max(3,Number(env.ADMIN_CRASH_ALERT_THRESHOLD||5))
  if(crashes<threshold)return
  const hour=new Date(scheduledTime).toISOString().slice(0,13)
  const key='ops:crash-alert:'+hour
  if(env.KV&&await env.KV.get(key))return
  const groups=Array.isArray(core.groups)?core.groups:[]
  const groupLines=groups.flatMap(x=>{
    const type=clean(x.error_type||'Unknown',120), group=clean(x.group_id||'',80)
    const shortGroup=group?' ['+group.slice(0,24)+']':''
    const deviceCount=Math.max(0,Number(x.devices||0))
    const lines=['• '+type+shortGroup+' — '+x.count+' reports — '+deviceCount+' device'+(deviceCount===1?'':'s')+' — latest '+(x.latest||'')]
    const app=clean(x.app_version||'',64)
    if(app)lines.push('  App: '+app+(x.version_code!=null?' ('+x.version_code+')':''))
    const description=crashEmailDetail(x.sample_description,320)
    if(description)lines.push('  Sample: '+description)
    const stack=crashEmailDetail(x.sample_stack,420)
    if(stack)lines.push('  Stack: '+stack)
    return lines
  })
  await email(env,'O alert · '+crashes+' crashes in the last hour', [
    'Otya End recorded '+crashes+' crash reports in the last hour.','',...groupLines,'',
    'Review O before taking any destructive or customer-facing action.','Generated '+new Date(scheduledTime).toISOString(),
  ].join('\n'),'o/crash-alert/'+hour)
  if(env.KV)await env.KV.put(key,'1',{expirationTtl:7200})
}
function churnRisk(days){
  if(days>=12)return{risk:'high',reason:`No registered Otya activity for ${days} days.`}
  if(days>=10)return{risk:'medium',reason:`No registered Otya activity for ${days} days.`}
  return{risk:'low',reason:`No registered Otya activity for ${days} days.`}
}

async function churnSignals(env){
  if(!env.KV?.put)return
  const result=await coreRequest(env,'users/churn-candidates',{query:{limit:String(MAX_CHURN_SIGNALS)}})
  for(const row of (Array.isArray(result.users)?result.users:[])){
    const id=String(row.user_id||'')
    if(!id)continue
    const lastSeen=new Date(row.last_seen_at||0).getTime()
    if(!Number.isFinite(lastSeen)||lastSeen<=0)continue
    const days=Math.max(0,Math.floor((Date.now()-lastSeen)/86400000))
    const risk=churnRisk(days)
    await env.KV.put('ai:churn:'+id,JSON.stringify({risk:risk.risk,reason:risk.reason,updated_at:new Date().toISOString()}),{expirationTtl:604800})
  }
}

async function dispatchDailyD1Backups(env,scheduledTime){
  const workflow=env.OBACKUP_WORKFLOW
  if(!workflow||typeof workflow.createBatch!=='function'){
    throw new Error('OBackup Workflow binding is unavailable.')
  }
  const dateKey=new Date(scheduledTime).toISOString().slice(0,10)
  const instances=DAILY_D1_BACKUP_TARGETS.map(([databaseName,key])=>({
    id:'o-backup-'+dateKey+'-'+key,
    params:{databaseName},
  }))
  const result=await workflow.createBatch({instances})
  const createdCount=Array.isArray(result?.created)?result.created.length:0
  const errors=Array.isArray(result?.errors)?result.errors:[]
  console.log('[O scheduled] OBackup dispatch:',JSON.stringify({
    dateKey,
    requestedCount:instances.length,
    createdCount,
    failedCount:errors.length,
  }))
  if(errors.length){
    throw new Error('D1 backup Workflow dispatch failed for '+errors.length+' target(s).')
  }
  return {dateKey,requestedCount:instances.length,createdCount}
}

export default {
  ...aiWorker,
  async fetch(request,env,ctx){
    const runtimeEnv=withAiGateway(env)
    const url=new URL(request.url)
    if(url.pathname.startsWith('/api/admin/ai/actions/')) return handleOwnerActions(request,runtimeEnv)
    if(url.pathname.startsWith('/api/admin/ai/support/')) return handleSupportEmailAdmin(request,runtimeEnv)
    if(url.pathname.startsWith('/api/admin/ai/console/')) return ownerAgentFetch(request,runtimeEnv)
    if(url.pathname==='/api/admin/ai/connectors/status'||url.pathname.startsWith('/api/admin/ai/connectors/gmail/')||url.pathname==='/api/ai/oauth/google/callback') return handleGmailConnector(request,runtimeEnv)
    if(url.pathname==='/api/ai/chat')return json({error:'owner_only',message:'O is a private owner workspace.'},410)
    if(url.pathname.startsWith('/api/telegram/')) return new Response(JSON.stringify({error:'Telegram transport is owned by OEnd'}),{status:404,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
    return aiWorker.fetch(request,runtimeEnv,ctx)
  },
  async queue(batch,env,ctx){
    return aiWorker.queue(batch,withAiGateway(env),ctx)
  },
  async scheduled(event,env,ctx){
    const runtimeEnv=withAiGateway(env)
    if(event.cron!=='0 * * * *') {
      console.warn('[O scheduled] Ignoring unexpected cron event.')
      return
    }

    // One hourly trigger replaces the former hourly, daily and weekly
    // triggers. Cron events are UTC: preserve the prior 05:00 daily and
    // Monday 06:00 weekly report times while keeping urgent checks hourly.
    const scheduledTime=Number(event.scheduledTime)||Date.now()
    const scheduledDate=new Date(scheduledTime)
    const tasks=[['urgent-review',()=>urgent(runtimeEnv,scheduledTime)]]
    if(scheduledDate.getUTCHours()===4&&scheduledDate.getUTCMinutes()===0) {
      tasks.push(['daily-d1-backup-dispatch',()=>dispatchDailyD1Backups(runtimeEnv,scheduledTime)])
    }
    if(scheduledDate.getUTCHours()===5) {
      tasks.push(['daily-brief',()=>daily(runtimeEnv,scheduledTime)])
      tasks.push(['churn-signals',()=>churnSignals(runtimeEnv)])
    }
    if(scheduledDate.getUTCHours()===6&&scheduledDate.getUTCDay()===1) {
      tasks.push(['weekly-review',()=>weekly(runtimeEnv,scheduledTime)])
    }

    ctx.waitUntil(Promise.all(tasks.map(async ([name,run])=>{
      try {
        await run()
      } catch(error) {
        const reason=error instanceof Error?crashEmailDetail(error.message,180):'UnknownError'
        console.error('[O scheduled] Task failed:',name,reason)
      }
    })))
  }
}

export { OtyaOwnerAgent } from './owner-agent.mjs'
