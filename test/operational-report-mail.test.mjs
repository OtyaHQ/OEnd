import test from 'node:test'
import assert from 'node:assert/strict'
import { sendOtyaOperationalReport } from '../src/lib/operational-report-mail.mjs'
import { handleOEndOperationalMail } from '../auth-worker/src/oend-operational-mail.ts'
import { readBoundedJsonObject } from '../auth-worker/src/bounded-json.ts'
const secret = 'test-only-' + 'x'.repeat(56)
const recipient = 'synthetic-owner@local.invalid'
const senderConfig = {OTYA_OEND_MAIL_VIA_OID:'true',OTYA_OEND_MAIL_SERVICE_TOKEN:{get:async()=>secret},ADMIN_REPORT_EMAIL:recipient,RESEND_API_KEY:'unused-legacy'}
const receiverConfig = {OTYA_OEND_MAIL_VIA_OID:'true',OTYA_OEND_MAIL_SERVICE_TOKEN:secret,ADMIN_EMAILS:recipient}
const deniedDirect = async()=>assert.fail('must not contact separate provider')
function makeReceiver({env=receiverConfig,send=async()=> 'synthetic-accepted',reserve=async()=>true}={}){
 return request => handleOEndOperationalMail(request,env,{
  authenticate:async(provided,value)=>provided===value&&provided.length>=32,
  read:readBoundedJsonObject,reserve,send,
 })
}
function privateRequest(payload,token=secret,service='oend',query=''){
 return new Request('https://oid.internal/internal/notifications/oend/operational-report'+query,{
  method:'POST',headers:{'content-type':'application/json','x-otya-service':service,'x-otya-service-token':token},
  body:JSON.stringify(payload),
 })
}
test('OEnd reports are accepted by one OID transport using a fixed recipient and unchanged release key',async()=>{
 const sent=[]
 const captured=[]
 const receiver=makeReceiver({send:async(mail)=>{sent.push(mail);return 'synthetic-accepted'}})
 const config={...senderConfig,AUTH:{async fetch(request){captured.push(await request.clone().json());return receiver(request)}}}
 const a=await sendOtyaOperationalReport(config,'release-report','Release complete','Synthetic body',{request:deniedDirect})
 const b=await sendOtyaOperationalReport(config,'release-report','Release complete','Synthetic body',{request:deniedDirect})
 assert.deepEqual(a,{sent:true,id:'synthetic-accepted'})
 assert.deepEqual(a,b)
 assert.equal(captured[0].idempotencyKey,captured[1].idempotencyKey)
 assert.equal(captured[0].to,undefined)
 assert.deepEqual(sent[0].to,[recipient])
 assert.equal(sent[0].from,'Otya <noreply@otya.site>')
 assert.equal(sent[0].idempotencyKey,captured[0].idempotencyKey)
 let directKey
 await sendOtyaOperationalReport({...config,OTYA_OEND_MAIL_VIA_OID:'false'},'release-report','Release complete','Synthetic body',{request:async(_url,options)=>{
  directKey=options.headers['Idempotency-Key'];return Response.json({id:'fixture'})
 }})
 assert.equal(directKey,captured[0].idempotencyKey)
})
test('daily report has a stable per-date key even if observed counts change',async()=>{
 const keys=[]
 const config={...senderConfig,AUTH:{async fetch(request){keys.push((await request.json()).idempotencyKey);return Response.json({accepted:true,emailId:'fixture'},{status:202})}}}
 for(const msg of ['1 download','2 downloads'])await sendOtyaOperationalReport(config,'daily-abuse-report','Daily report',msg,{day:'2026-12-27',request:deniedDirect})
 assert.deepEqual(keys,['otya-daily-abuse/2026-12-27','otya-daily-abuse/2026-12-27'])
})
test('private capability rejects wrong caller, extra fields, altered key, oversized body and disabled configuration',async()=>{
 const payload={purpose:'daily-abuse-report',subject:'Synthetic',text:'Body',idempotencyKey:'otya-daily-abuse/2026-12-27'}
 const receive=makeReceiver({send:async()=>assert.fail('unexpected send')})
 assert.equal((await receive(privateRequest(payload,'wrong'))).status,403)
 assert.equal((await receive(privateRequest(payload,secret,'o'))).status,403)
 assert.equal((await receive(privateRequest({...payload,to:'other@local.invalid'}))).status,400)
 assert.equal((await receive(privateRequest({...payload,purpose:'support-reply'}))).status,400)
 assert.equal((await receive(privateRequest({...payload,subject:'text\nBcc: other@local.invalid'}))).status,400)
 assert.equal((await receive(privateRequest({...payload,idempotencyKey:'other'}))).status,400)
 assert.equal((await receive(privateRequest({...payload,text:'x'.repeat(40*1024)}))).status,400)
 assert.equal((await receive(privateRequest(payload,secret,'oend','?extra=x'))).status,404)
 assert.equal((await receive(new Request('https://oid.internal/internal/notifications/oend/operational-report'))).status,405)
 assert.equal((await makeReceiver({env:{...receiverConfig,OTYA_OEND_MAIL_VIA_OID:'false'}})(privateRequest(payload))).status,404)
 assert.equal((await makeReceiver({env:{...receiverConfig,ADMIN_EMAILS:recipient+',other@local.invalid'}})(privateRequest(payload))).status,503)
 assert.equal((await makeReceiver({reserve:async()=>false})(privateRequest(payload))).status,429)
})
test('OID configuration or ambiguous response cannot trigger the legacy sender',async()=>{
 for(const binding of [
  {fetch:async()=>{throw new Error('ambiguous')}},
  {fetch:async()=>new Response('lost',{status:503})},
  {fetch:async()=>Response.json({accepted:true})},
  {fetch:async()=>new Response('x'.repeat(5000))}
 ]){
  await assert.rejects(()=>sendOtyaOperationalReport({...senderConfig,AUTH:binding},'release-report','Subject','Body',{request:deniedDirect}))
 }
 const r=await sendOtyaOperationalReport({...senderConfig,OTYA_OEND_MAIL_SERVICE_TOKEN:''},'release-report','Subject','Body',{request:deniedDirect})
 assert.equal(r.sent,false)
})
