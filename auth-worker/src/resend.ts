/**
 * Server-side Resend transport for Otya authentication emails.
 */

export interface ResendEmail {
  from: string
  to: string[]
  subject: string
  text: string
  replyTo?: string
  /** Stable per logical notification; reused on retries within Resend's window. */
  idempotencyKey?: string
  /** Restricted provider headers used for a verified reply to an existing message. */
  headers?: Record<string, string>
  /** Provider tags for operational classification; never used for recipient authorization. */
  tags?: Array<{ name: string; value: string }>
  /** Force plain HTML/text rendering rather than matching an account-notice template. */
  skipTemplate?: boolean
}

interface ResendResponse { id?: string; message?: string; name?: string; statusCode?: number }
interface TemplateSelection { id: string; variables: Record<string, string | number> }

const OTYA_SUPPORT_EMAIL = 'support@otya.site'
const OTYA_LOGO_URL = 'https://otya.site/otya-app-icon.webp'

function escapeHtml(value: string): string {
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')
}

function renderParagraph(line: string): string {
  const safe = escapeHtml(line.trim())
  if (!safe) return '<tr><td style="height:10px;font-size:1px;line-height:1px">&nbsp;</td></tr>'
  const isOtp = /^[A-Z][0-9]{4}$/.test(line.trim())
  if (isOtp) return `<tr><td bgcolor="#EAFBFF" style="background-color:#EAFBFF;padding-top:18px;padding-bottom:18px;padding-left:18px;padding-right:18px;border-radius:16px;border-width:1px;border-style:solid;border-color:#A8EEFF;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:32px;line-height:40px;font-weight:800;letter-spacing:8px;color:#08265C">${safe}</td></tr>`
  const isSignature = line.trim().startsWith('—')
  return `<tr><td style="padding-bottom:12px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:${isSignature?'#60748C':'#344054'}">${safe}</td></tr>`
}

function renderEmailHtml(subject: string, text: string): string {
  const body = text.split('\n').map(renderParagraph).join('')
  const preheader = text.split('\n').map(line => line.trim()).find(Boolean) ?? subject
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>${escapeHtml(subject)}</title></head><body style="margin:0;padding:0;background-color:#F5FAFF;font-family:Arial,Helvetica,sans-serif"><div style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all">${escapeHtml(preheader)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#F5FAFF" style="background-color:#F5FAFF;padding-top:28px;padding-bottom:28px;padding-left:14px;padding-right:14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin-left:auto;margin-right:auto"><tr><td bgcolor="#FFFFFF" style="background-color:#FFFFFF;padding-top:24px;padding-bottom:24px;padding-left:26px;padding-right:26px;border-top-left-radius:22px;border-top-right-radius:22px;border-width:1px;border-style:solid;border-color:#D7E8F8;border-bottom-width:0"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="vertical-align:middle"><img src="${OTYA_LOGO_URL}" alt="" width="60" height="60" border="0" style="display:block;width:60px;height:60px;max-width:100%;background-color:#FFFFFF" /></td><td style="vertical-align:middle;padding-left:10px;font-size:25px;font-weight:800;color:#08265C">Otya</td></tr></table></td></tr><tr><td bgcolor="#FFFFFF" style="background-color:#FFFFFF;padding-top:8px;padding-bottom:28px;padding-left:26px;padding-right:26px;border-bottom-left-radius:22px;border-bottom-right-radius:22px;border-width:1px;border-style:solid;border-color:#D7E8F8;border-top-width:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding-bottom:20px;font-family:Arial,Helvetica,sans-serif;font-size:24px;line-height:32px;font-weight:800;color:#0A1020">${escapeHtml(subject)}</td></tr>${body}<tr><td style="padding-top:18px;border-top-width:1px;border-top-style:solid;border-top-color:#D7E8F8;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#60748C">This is an official Otya service message. Never share passwords, verification codes or recovery codes.<br/>Need help? <a href="mailto:${OTYA_SUPPORT_EMAIL}" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#1677FF;text-decoration:underline">${OTYA_SUPPORT_EMAIL}</a></td></tr></table></td></tr></table></td></tr></table></body></html>`
}

function extractOtp(text: string): string | null { return text.match(/\b[A-Z][0-9]{4}\b/)?.[0] ?? null }
function extractMinutes(text: string, fallback=10): number { const match=text.match(/expires? in\s+(\d+)\s+minutes?/i); const value=match?Number.parseInt(match[1],10):fallback; return Number.isFinite(value)&&value>0?value:fallback }
function extractName(text: string): string { const name=text.match(/\b(?:Hi|Hello|Welcome)\s+([^,\n.!]+)/i)?.[1]?.trim(); if(!name||name.length>80||/^(to|your|the|otya)$/i.test(name))return 'there'; return name }

function selectTemplate(email: ResendEmail): TemplateSelection | null {
  const subject=email.subject.toLowerCase(); const otp=extractOtp(email.text); const name=extractName(email.text)
  // Keep privileged-code instructions and subject intact.
  if (subject.includes('admin') || subject.includes('owner security')) return null
  if(subject.includes('verification code')&&otp)return{id:'otya-verification-code-1',variables:{NAME:name,CODE:otp,MINUTES:extractMinutes(email.text)}}
  if((subject.includes('password')||subject.includes('reset'))&&otp)return{id:'otya-password-reset-1',variables:{NAME:name,CODE:otp,MINUTES:extractMinutes(email.text)}}
  if(subject.includes('welcome'))return{id:'otya-welcome-1',variables:{NAME:name}}
  if(subject.includes('security')||subject.includes('new login')){
    const time=email.text.match(/Time\s*:\s*([^\n]+)/i)?.[1]?.trim(); const device=email.text.match(/Device\s*:\s*([^\n]+)/i)?.[1]?.trim(); const location=email.text.match(/Location\s*:\s*([^\n]+)/i)?.[1]?.trim(); const message=email.text.split('\n').map(line=>line.trim()).find(line=>/detected|security|login|signed in/i.test(line)&&!/^hi\b/i.test(line))??'We detected security-related activity on your Otya account.'
    return{id:'otya-security-alert-1',variables:{NAME:name,MESSAGE:message,DEVICE:device||'Otya app or web account',LOCATION:location||'Not shown for privacy',TIME:time||'Not provided'}}
  }
  if(subject.includes('service')||subject.includes('notice')||subject.includes('maintenance'))return{id:'otya-service-notice-1',variables:{NAME:name,MESSAGE:email.text.trim(),STATUS:subject.includes('maintenance')?'Maintenance':'Information'}}
  return null
}

class ResendDeliveryError extends Error {
  readonly status: number
  readonly retryAfterMs?: number
  constructor(status: number, retryAfterMs?: number) {
    super(`Resend email failed (HTTP ${status})`)
    this.status = status
    this.retryAfterMs = retryAfterMs
  }
}

const MAX_RESEND_ATTEMPTS = 3
const RESEND_REQUEST_TIMEOUT_MS = 10000
const MAX_RESEND_RESPONSE_BYTES = 64 * 1024

/** A successful HTTP response without an acceptance ID is ambiguous; never resend. */
class ResendAcceptanceUnknownError extends Error {
  constructor() {
    super('Resend did not confirm delivery acceptance')
    this.name = 'ResendAcceptanceUnknownError'
  }
}

async function readAcceptance(response: Response, signal: AbortSignal): Promise<ResendResponse> {
  const length = response.headers.get('content-length')
  if (!response.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_RESEND_RESPONSE_BYTES))) {
    void response.body?.cancel().catch(() => {})
    throw new ResendAcceptanceUnknownError()
  }
  const reader = response.body.getReader()
  const cancel = () => { void reader.cancel().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      if (signal.aborted) throw new ResendAcceptanceUnknownError()
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_RESEND_RESPONSE_BYTES) throw new ResendAcceptanceUnknownError()
      chunks.push(value)
    }
    if (signal.aborted) throw new ResendAcceptanceUnknownError()
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ResendAcceptanceUnknownError()
    const id = (data as ResendResponse).id
    if (typeof id !== 'string' || !id.trim() || id.length > 256) throw new ResendAcceptanceUnknownError()
    return { id }
  } catch {
    cancel()
    if (signal.aborted) throw new DOMException('Resend request deadline exceeded', 'TimeoutError')
    throw new ResendAcceptanceUnknownError()
  } finally {
    signal.removeEventListener('abort', cancel)
    reader.releaseLock()
  }
}

function retryAfterMilliseconds(value: string | null): number | undefined {
  if (!value) return undefined
  const seconds = Number(value)
  const delay = Number.isFinite(seconds) && seconds >= 0
    ? seconds * 1000
    : Date.parse(value) - Date.now()
  return Number.isFinite(delay) && delay >= 0 ? Math.min(delay, 5000) : undefined
}

function isRetryableResendError(error: unknown): boolean {
  if (error instanceof ResendDeliveryError) {
    return error.status === 408 || error.status === 425 || error.status === 429 || error.status >= 500
  }
  return error instanceof TypeError
    || (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))
}

async function postEmail(apiKey: string, payload: Record<string, unknown>, idempotencyKey: string): Promise<ResendResponse> {
  if (idempotencyKey.length > 256 || !idempotencyKey.trim()) {
    throw new Error('Invalid Resend idempotency key')
  }

  let earlierRetryableError: unknown
  for (let attempt = 0; attempt < MAX_RESEND_ATTEMPTS; attempt++) {
    const controller = new AbortController()
    let deadline: ReturnType<typeof setTimeout> | undefined
    let retryDelay: number | undefined
    try {
      return await Promise.race([
        (async () => {
          const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'Idempotency-Key': idempotencyKey,
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
            redirect: 'error',
            cache: 'no-store',
          })
          // A non-success response's body is not needed and must not block classification.
          if (!response.ok) {
            void response.body?.cancel().catch(() => {})
            throw new ResendDeliveryError(response.status, retryAfterMilliseconds(response.headers.get('retry-after')))
          }
          return await readAcceptance(response, controller.signal)
        })(),
        new Promise<never>((_, reject) => {
          deadline = setTimeout(() => {
            reject(new DOMException('Resend request deadline exceeded', 'TimeoutError'))
            controller.abort()
          }, RESEND_REQUEST_TIMEOUT_MS)
        }),
      ])
    } catch (error) {
      if (attempt >= MAX_RESEND_ATTEMPTS - 1 || !isRetryableResendError(error)) {
        // An earlier ambiguous submission must never trigger a new fallback send.
        throw earlierRetryableError ?? error
      }
      earlierRetryableError = error
      const backoff = error instanceof ResendDeliveryError && error.retryAfterMs !== undefined
        ? error.retryAfterMs
        : Math.min(400 * (2 ** attempt), 1600)
      retryDelay = backoff + Math.floor(Math.random() * 150)
    } finally {
      if (deadline !== undefined) clearTimeout(deadline)
      controller.abort()
    }
    if (retryDelay !== undefined) await new Promise(resolve => setTimeout(resolve, retryDelay))
  }
  throw new Error('Resend email attempts exhausted')
}

function fallbackPayload(email:ResendEmail):Record<string,unknown>{return{from:email.from.replaceAll('OTYA','Otya'),to:email.to,subject:email.subject.replaceAll('OTYA','Otya'),text:email.text.replaceAll('OTYA','Otya'),html:renderEmailHtml(email.subject.replaceAll('OTYA','Otya'),email.text.replaceAll('OTYA','Otya')),reply_to:email.replyTo??OTYA_SUPPORT_EMAIL,...(email.headers?{headers:email.headers}:{}),...(email.tags?{tags:email.tags}:{})}}

/** Explicitly configured server-side transport; never selected from a request. */
export interface OtyaEmailTransport {
  send(email: ResendEmail & { idempotencyKey: string }): Promise<string>
}

export async function sendResendEmail(apiKey:string|undefined,email:ResendEmail,transport?:OtyaEmailTransport):Promise<string>{
  if (transport) {
    const idempotencyKey = email.idempotencyKey ?? crypto.randomUUID()
    if (!idempotencyKey.trim() || idempotencyKey.length > 256) throw new Error('Invalid email idempotency key')
    const id = await transport.send({ ...email, idempotencyKey })
    if (typeof id !== 'string' || !id.trim() || id.length > 256) throw new Error('Email acceptance not confirmed')
    return id
  }
  if(!apiKey)throw new Error('RESEND_API_KEY is not configured')
  const requestKey = email.idempotencyKey ?? crypto.randomUUID()
  if (requestKey.length > 256 || !requestKey.trim()) throw new Error('Invalid Resend idempotency key')
  const template=email.skipTemplate ? null : selectTemplate(email)
  if (template) {
    try {
      const data = await postEmail(apiKey, {
        from: email.from.replaceAll('OTYA', 'Otya'), to: email.to,
        subject: email.subject.replaceAll('OTYA', 'Otya'),
        template,
        ...(email.headers ? { headers: email.headers } : {}),
        ...(email.tags ? { tags: email.tags } : {}),
        reply_to: email.replyTo ?? OTYA_SUPPORT_EMAIL,
      }, requestKey)
      return data.id!
    } catch (error) {
      // Retry with HTML only after explicit rejection, never ambiguous failure.
      if (!(error instanceof ResendDeliveryError) || ![400, 404, 422].includes(error.status)) throw error
      console.warn('[auth/email] template rejected; using branded fallback')
    }
  }
  const fallbackKey = requestKey.length <= 247
    ? `${requestKey}:fallback`
    : `fallback:${Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(requestKey)))).map(byte => byte.toString(16).padStart(2, '0')).join('')}`
  const data=await postEmail(apiKey,fallbackPayload(email),fallbackKey);return data.id!
}


