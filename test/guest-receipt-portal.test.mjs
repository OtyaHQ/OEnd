import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {handleGuestReceiptPortal} from '../src/lib/guest-receipt-portal.mjs';
const url='https://otya.site/receipts',token='a'.repeat(32),reference='OTY-FIXTURE',credential='fixture-credential-'.repeat(3);
const receipt={reference,companyName:'Example Shop',branchName:'Main',issuedAt:'2026-12-29 12:30:00',currency:'UGX',paymentMethod:'CASH',subtotal:3000,discount:0,tax:0,total:3000,items:[{name:'Cable <demo>',quantity:2,unitPrice:1500,discount:0,total:3000,internalCost:500}],privatePhone:'private',actor:'private'};
function fixture(){const seen=[];const env={GUEST_RECEIPT_LINKS_ENABLED:'true',GUEST_RECEIPT_SERVICE_TOKEN:credential,RATE_LIMITER:{limit:async()=>({success:true})},OPOINT_API:{async fetch(r){seen.push(r);return Response.json({receipt,private:'private'},{headers:{'set-cookie':'ignore=me'}})}}};return {seen,env};}
const post=(data={token,reference},opts={})=>new Request(opts.url||url,{method:'POST',headers:{origin:'https://otya.site','content-type':'application/json','cf-connecting-ip':'192.0.2.1',cookie:'private-session=ignore',authorization:'Bearer ignore',...opts.headers},body:typeof data==='string'?data:JSON.stringify(data)});
test('guest portal is feature-gated and renders without external resources or account/session scripts',async()=>{
 const f=fixture();assert.equal((await handleGuestReceiptPortal(new Request(url),{})).status,404);const r=await handleGuestReceiptPortal(new Request(url),f.env);assert.equal(r.status,200);const html=await r.text();assert.match(r.headers.get('content-security-policy'),/script-src 'nonce-[a-f0-9]+'/);assert.equal(r.headers.get('referrer-policy'),'no-referrer');assert.match(html,/history.replaceState\(null,'',location.pathname\)/);assert.match(html,/n.textContent=value/);assert.match(html,/credentials:'omit'/);assert.doesNotMatch(html,/localStorage|sessionStorage|<script[^>]+src=|<iframe|google-analytics/);assert.equal(f.seen.length,0);
});
test('one bounded guest receipt POST forwards only its two fields and dedicated service credential; output strips extra data',async()=>{
 const f=fixture();const r=await handleGuestReceiptPortal(post(),f.env);assert.equal(r.status,200);const data=await r.json();assert.equal(data.receipt.total,3000);assert.equal(data.receipt.items[0].name,'Cable <demo>');assert.ok(!JSON.stringify(data).includes('private'));assert.ok(!JSON.stringify(data).includes('internalCost'));assert.equal(r.headers.get('set-cookie'),null);assert.equal(r.headers.get('cache-control'),'private, no-store, max-age=0');const req=f.seen[0];assert.equal(req.url,'https://opoint.internal/internal/customer/guest-receipt');assert.equal(req.headers.get('x-otya-guest-receipt-token'),credential);assert.equal(req.headers.get('cookie'),null);assert.equal(req.headers.get('authorization'),null);assert.deepEqual(await req.json(),{token,reference});
});
test('wrong origin, query credentials, malformed body, disabled access and missing rate limiter fail closed',async()=>{
 const f=fixture();for(const req of [post({token,reference},{headers:{origin:'https://other.invalid'}}),post({token,reference},{url:url+'?token=x'}),post('null'),post({token,reference,other:'x'}),post({token:'bad',reference})])assert.equal((await handleGuestReceiptPortal(req,f.env)).status,404);assert.equal((await handleGuestReceiptPortal(post('x'.repeat(1025)),f.env)).status,413);assert.equal((await handleGuestReceiptPortal(post(),{...f.env,RATE_LIMITER:null})).status,404);assert.equal((await handleGuestReceiptPortal(post(),{...f.env,RATE_LIMITER:{limit:async()=>({success:false})}})).status,429);assert.equal(f.seen.length,0);
});
test('gateway exposes only the exact apex receipt path and preserves its no-referrer headers',()=>{const router=readFileSync(new URL('../src/production-router.mjs',import.meta.url),'utf8');assert.match(router,/host === APP_HOST && url.pathname === '\/receipts'\) return handleGuestReceiptPortal/);assert.match(router,/pathname === '\/receipts'\) headers.set\('Referrer-Policy', 'no-referrer'\)/);});

test('normal OpenNext HTML still receives canonical browser security policy without request scope',async()=>{
 const router=readFileSync(new URL('../src/production-router.mjs',import.meta.url),'utf8');
 const start=router.indexOf('function applyCanonicalBrowserPolicy(response) {');
 const end=router.indexOf('async function dispatchOpenNext',start);
 assert.ok(start>=0&&end>start);
 const apply=runInNewContext(router.slice(start,end)+'\napplyCanonicalBrowserPolicy',{Response,Headers,CANONICAL_CSP:"default-src 'self'"});
 const result=apply(new Response('<html>ordinary page</html>',{headers:{'content-type':'text/html'}}));
 assert.equal(result.headers.get('referrer-policy'),'strict-origin-when-cross-origin');
 assert.equal(result.headers.get('content-security-policy'),"default-src 'self'");
 assert.equal(result.headers.get('x-frame-options'),'DENY');
 assert.equal(await result.text(),'<html>ordinary page</html>');
});
