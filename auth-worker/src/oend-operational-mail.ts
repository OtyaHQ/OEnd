// An OEnd-specific private capability, not a generic mail relay or public API.
type Secret = string | {get(): Promise<string>}
type Env = {
  OTYA_OEND_MAIL_VIA_OID?: string
  OTYA_OEND_MAIL_SERVICE_TOKEN?: Secret
  ADMIN_EMAILS?: string
}
type Mail = {from:string;to:string[];subject:string;text:string;idempotencyKey:string;skipTemplate:true}
type Ports = {
  authenticate(provided:string, value:Secret|undefined): Promise<boolean>
  read(request:Request, maxBytes:number): Promise<Record<string,unknown>|null>
  reserve(purpose:string): Promise<boolean>
  send(mail:Mail): Promise<string>
}
const PATH = '/internal/notifications/oend/operational-report'
const encoder = new TextEncoder()
function reply(data:unknown,status:number):Response {
  return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
}
export async function handleOEndOperationalMail(request:Request,env:Env,ports:Ports):Promise<Response|null>{
  const url = new URL(request.url)
  if(url.pathname!==PATH)return null
  if(request.method!=='POST')return reply({error:'method_not_allowed'},405)
  if(url.search || env.OTYA_OEND_MAIL_VIA_OID!=='true')return reply({error:'not_found'},404)
  if(request.headers.get('x-otya-service')!=='oend' ||
    !(await ports.authenticate(request.headers.get('x-otya-service-token')??'',env.OTYA_OEND_MAIL_SERVICE_TOKEN)))return reply({error:'service_not_allowed'},403)
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')??''))return reply({error:'invalid_content_type'},415)
  const body=await ports.read(request,28*1024)
  if(!body || Object.keys(body).sort().join(',')!=='idempotencyKey,purpose,subject,text')return reply({error:'invalid_report'},400)
  const {purpose,subject,text,idempotencyKey}=body
  if((purpose!=='release-report'&&purpose!=='daily-abuse-report')||typeof subject!=='string'||!subject.trim()||subject.length>180||/[\x00-\x1f\x7f]/.test(subject)||typeof text!=='string'||!text.trim()||encoder.encode(text).byteLength>24*1024||typeof idempotencyKey!=='string')return reply({error:'invalid_report'},400)
  // Do not let a caller choose a recipient. The verified deployed OID admin
  // configuration contains the same single recipient as OEnd's report setting.
  const recipients=(typeof env.ADMIN_EMAILS==='string'?env.ADMIN_EMAILS:'').split(',').map(s=>s.trim()).filter(Boolean)
  if(recipients.length!==1||recipients[0].length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(recipients[0]))return reply({error:'report_recipient_not_configured'},503)
  const from='Otya <noreply@otya.site>'
  if(purpose==='release-report'){
    const raw=JSON.stringify({from,to:recipients,subject,text})
    const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(raw)))
    const digest=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
    if(idempotencyKey!=='otya-release-report/'+digest)return reply({error:'invalid_report_key'},400)
  }else if(!/^otya-daily-abuse\/\d{4}-\d{2}-\d{2}$/.test(idempotencyKey))return reply({error:'invalid_report_key'},400)
  try{
    if(!(await ports.reserve(purpose)))return reply({error:'rate_limited'},429)
    const emailId=await ports.send({from,to:recipients,subject,text,idempotencyKey,skipTemplate:true})
    if(typeof emailId!=='string'||!emailId.trim())return reply({error:'delivery_unconfirmed'},502)
    return reply({accepted:true,emailId},202)
  }catch{return reply({error:'delivery_unconfirmed'},502)}
}
