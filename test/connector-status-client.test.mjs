import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { verifyInternalSignature } from "../services/ug-payment-connector/src/security.ts";
import { createConnectorStatusClient } from "../src/lib/connector-status-client.mjs";

const internalSecret="synthetic-transport-credential-00001",hmacSecret="synthetic-signing-credential-00000002";
const ref="synthetic-ref-001";
test("status transport interops with the connector's actual signature verifier using private HTTP",async()=>{
  const seen=new Set();
  const server=createServer((req,res)=>{
    assert.equal(req.url,"/api/operations/"+ref);
    const valid=verifyInternalSignature({suppliedSecret:req.headers["x-internal-secret"],expectedSecret:internalSecret,signature:req.headers["x-internal-signature"],timestamp:req.headers["x-internal-timestamp"],nonce:req.headers["x-internal-nonce"],method:req.method,url:req.url,rawBody:Buffer.alloc(0),hmacSecret,clockSkewSeconds:30});
    assert.equal(valid,true);
    assert.equal(seen.has(req.headers["x-internal-nonce"]),false);
    seen.add(req.headers["x-internal-nonce"]);
    res.writeHead(200,{"content-type":"application/json"});
    res.end(JSON.stringify({operation:{reference_id:ref,provider:"mtn",operation_kind:"collection",status:"pending",provider_reference:"do-not-expose"}}));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  try {
    const client=createConnectorStatusClient({origin:"http://127.0.0.1:"+server.address().port,internalSecret,hmacSecret});
    const expected={kind:"observation",referenceId:ref,provider:"mtn",status:"pending"};
    assert.deepEqual(await client.observe({referenceId:ref,provider:"mtn"}),expected);
    assert.deepEqual(await client.observe({referenceId:ref,provider:"mtn"}),expected);
    assert.equal(seen.size,2);
    await assert.rejects(client.observe({referenceId:ref,provider:"interswitch"}),/Invalid/);
    await assert.rejects(client.observe({referenceId:"../other",provider:"mtn"}),/Invalid/);
  } finally { await new Promise(resolve=>server.close(resolve)); }
});
test("ambiguous connector results are unknown and cannot be treated as payment failure or success",async()=>{
  for(const response of [
    new Response(null,{status:404}),new Response(null,{status:503}),new Response(null,{status:302}),
    Response.json({operation:{reference_id:ref,provider:"airtel",operation_kind:"collection",status:"succeeded"}}),
    Response.json({operation:{reference_id:ref,provider:"mtn",operation_kind:"sms",status:"succeeded"}}),
    Response.json({data:"x".repeat(33000)})
  ]){
    const client=createConnectorStatusClient({origin:"https://private.invalid",internalSecret,hmacSecret,fetchImpl:async()=>response});
    assert.equal((await client.observe({referenceId:ref,provider:"mtn"})).kind,"unknown");
  }
  assert.throws(()=>createConnectorStatusClient({origin:"http://remote.invalid",internalSecret,hmacSecret}),/private HTTPS/);
  assert.throws(()=>createConnectorStatusClient({origin:"https://private.invalid",internalSecret,hmacSecret:internalSecret}),/separate/);
});
