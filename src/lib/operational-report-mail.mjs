// One Otya operational-report contract. During migration the configured
// transport is selected once; an ambiguous OID attempt is NEVER resent directly.
const FROM = 'Otya <noreply@otya.site>'
const encoder = new TextEncoder()
const TIMEOUT_MS = 12_000
const PURPOSES = new Set(['release-report', 'daily-abuse-report'])
const MAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/

async function readSecret(binding) {
  try {
    const value = typeof binding === 'string' ? binding : await binding?.get?.()
    return typeof value === 'string' ? value : ''
  } catch { return '' }
}

async function parseAcceptance(response, signal) {
  // Only small provider/binding acceptance receipts are required.
  if (!response.body) return null
  const reader = response.body.getReader()
  let size = 0, raw = ''
  let abortRead
  const interrupted = new Promise(resolve => { abortRead = () => {
    void reader.cancel().catch(() => undefined)
    resolve(null)
  } })
  if (signal.aborted) abortRead()
  else signal.addEventListener('abort', abortRead, {once:true})
  const decoder = new TextDecoder('utf-8', { fatal: true })
  try {
    for (;;) {
      const chunk = await Promise.race([reader.read(), interrupted])
      if (!chunk || signal.aborted) return null
      const { done, value } = chunk
      if (done) break
      size += value.byteLength
      if (size > 4096) { void reader.cancel().catch(() => undefined); return null }
      raw += decoder.decode(value, {stream:true})
    }
    return JSON.parse(raw + decoder.decode())
  } catch { return null } finally { signal.removeEventListener('abort', abortRead); reader.releaseLock() }
}

export async function sendOtyaOperationalReport(env, purpose, subject, text, { request = fetch, day } = {}) {
  if (!PURPOSES.has(purpose) || typeof subject !== 'string' || !subject.trim() ||
      subject.length > 180 || /[\x00-\x1f\x7f]/.test(subject) || typeof text !== 'string' ||
      !text.trim() || encoder.encode(text).byteLength > 24 * 1024) throw new Error('Invalid operational report')
  if (purpose === 'daily-abuse-report' && (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day))) throw new Error('Invalid report day')
  const recipient = typeof env.ADMIN_REPORT_EMAIL === 'string' ? env.ADMIN_REPORT_EMAIL.trim() : ''
  if (!MAIL.test(recipient) || recipient.length > 254) return {sent:false,reason:'not-configured'}
  const body = JSON.stringify({from:FROM,to:[recipient],subject,text})
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(body))
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('')
  // Preserve release idempotency across the cutover; one abuse report per date.
  const idempotencyKey = purpose === 'release-report' ? 'otya-release-report/' + hash : 'otya-daily-abuse/' + day
  if (env.OTYA_OEND_MAIL_VIA_OID === 'true') {
    const secret = await readSecret(env.OTYA_OEND_MAIL_SERVICE_TOKEN)
    if (!env.AUTH?.fetch || !/^[\x21-\x7e]{32,512}$/.test(secret)) return {sent:false,reason:'not-configured'}
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    const response = await env.AUTH.fetch(new Request('https://oid.internal/internal/notifications/oend/operational-report',{
      method:'POST',redirect:'error',signal,
      headers:{'Content-Type':'application/json','X-Otya-Service':'oend','X-Otya-Service-Token':secret},
      body:JSON.stringify({purpose,subject,text,idempotencyKey}),
    }))
    if (!response.ok) {void response.body?.cancel().catch(()=>undefined);throw new Error('OID report rejected (HTTP '+response.status+')')}
    const receipt = await parseAcceptance(response, signal)
    if (receipt?.accepted !== true || typeof receipt.emailId !== 'string' || !receipt.emailId.trim()) throw new Error('OID report acceptance was not confirmed')
    return {sent:true,id:receipt.emailId}
  }
  if (env.OTYA_OEND_MAIL_VIA_OID !== undefined && env.OTYA_OEND_MAIL_VIA_OID !== 'false') return {sent:false,reason:'not-configured'}
  const token = await readSecret(env.RESEND_API_KEY)
  if (!token) return {sent:false,reason:'not-configured'}
  const signal = AbortSignal.timeout(10000)
  const response = await request('https://api.resend.com/emails',{
    method:'POST',redirect:'error',signal,
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':idempotencyKey},
    body,
  })
  if (!response.ok) {void response.body?.cancel().catch(()=>undefined);throw new Error('Operational report rejected (HTTP '+response.status+')')}
  const receipt = await parseAcceptance(response, signal)
  if(typeof receipt?.id !== 'string' || !receipt.id.trim()) throw new Error('Operational report acceptance was not confirmed')
  return {sent:true,id:receipt.id}
}
