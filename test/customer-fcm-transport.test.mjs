import assert from "node:assert/strict";
import test from "node:test";
import { createCustomerFcmTransport } from "../src/lib/customer-fcm-transport.mjs";

const cfg = { enabled: true, projectId: "otya-client-test-fixture", packageName: "com.otya.client", environment: "staging", verifiedStagingProjectId:"otya-client-test-fixture", getAccessToken: async () => "synthetic-test-access-token" };
const device = { product: "otya-client", environment: "staging", projectId: cfg.projectId, packageName: cfg.packageName, active: true, pushAllowed: true, token: "synthetic-registration-token" };

test("disabled or incomplete configuration does not request tokens or network", async () => {
  const fail = async () => assert.fail("unexpected call");
  assert.deepEqual(await createCustomerFcmTransport({getAccessToken: fail, fetchImpl: fail})(device), {status:"disabled"});
  assert.deepEqual(await createCustomerFcmTransport({...cfg, projectId: "", getAccessToken: fail, fetchImpl: fail})(device), {status:"configuration_required"});
});

test("inactive, opted-out, other app, wrong package or wrong environment devices are skipped", async () => {
  const fail = async () => assert.fail("unexpected call");
  const send = createCustomerFcmTransport({...cfg, getAccessToken: fail, fetchImpl: fail});
  for (const changes of [{active:false},{pushAllowed:false},{product:"legacy"},{packageName:"com.example.other"},{environment:"production"},{projectId:"other-test-project"},{token:"invalid token"}]) {
    assert.deepEqual(await send({...device,...changes}), {status:"skipped"});
  }
});

test("only an opaque generic inbox-refresh hint is sent to the pinned path and package", async () => {
  let calls = 0;
  const send = createCustomerFcmTransport({...cfg, getAccessToken: async scopes => {
    assert.deepEqual(scopes,{projectId:cfg.projectId,environment:"staging"});return "synthetic-test-access-token";
  }, fetchImpl: async (url, options) => {
    calls++;
    assert.equal(url,"https://fcm.googleapis.com/v1/projects/otya-client-test-fixture/messages:send");
    assert.equal(options.redirect,"error");
    assert.equal(options.headers.authorization,"Bearer synthetic-test-access-token");
    const {message} = JSON.parse(options.body);
    assert.deepEqual(Object.keys(message).sort(), ["android","data","notification","token"]);
    assert.equal(message.token,device.token);
    assert.deepEqual(message.data,{kind:"inbox_refresh"});
    assert.deepEqual(message.notification,{title:"Otya",body:"You have an update. Open Otya to view it."});
    assert.equal(message.android.restricted_package_name,cfg.packageName);
    assert.doesNotMatch(options.body,/customer-secret|123456789/);
    return new Response("{}",{status:200});
  }});
  assert.deepEqual(await send({...device, name:"customer-secret", amount:123456789}),{status:"accepted"});
  assert.equal(calls,1);
});

test("provider errors remain distinct and no raw response or token is returned", async () => {
  const fixtures = [
    [429, {}, "retry_later"], [503, {}, "retry_later"],
    [403, {}, "configuration_required"], [404, {}, "configuration_required"],
    [404, {error:{details:[{"@type":"type.googleapis.com/google.firebase.fcm.v1.FcmError",errorCode:"UNREGISTERED"}]}}, "unregistered"],
    [400, {}, "rejected"],
  ];
  for (const [status,body,expected] of fixtures) {
    const send = createCustomerFcmTransport({...cfg, fetchImpl:async()=>new Response(JSON.stringify(body),{status})});
    assert.deepEqual(await send(device),{status:expected});
  }
  assert.deepEqual(await createCustomerFcmTransport({...cfg,fetchImpl:async()=>{throw Error("network unavailable")}})(device),{status:"unknown"});
  assert.deepEqual(await createCustomerFcmTransport({...cfg,getAccessToken:async()=>{throw Error("missing credentials")}})(device),{status:"configuration_required"});
});


test("legacy project, invalid deadline and unsafe bearer values cannot reach FCM", async () => {
  const fail = async () => assert.fail("unexpected provider call");
  for (const projectId of ["otya-player", "opoint-otya-prod", "omyplay-otya-prod"]) {
    const send = createCustomerFcmTransport({...cfg, projectId, getAccessToken: fail, fetchImpl: fail});
    assert.deepEqual(await send({...device, projectId}), {status:"configuration_required"});
  }
  for (const timeoutMs of [0, -1, Infinity, 30001, 0.5]) {
    assert.deepEqual(await createCustomerFcmTransport({...cfg, timeoutMs, getAccessToken:fail, fetchImpl:fail})(device), {status:"configuration_required"});
  }
  for (const token of ["unsafe-token-with:punctuation", "unsafe-token-with\nnewline", "a".repeat(8193)]) {
    assert.deepEqual(await createCustomerFcmTransport({...cfg, getAccessToken:async()=>token, fetchImpl:fail})(device), {status:"configuration_required"});
  }
});

test("credential deadline prevents a delayed token from initiating a send", async () => {
  let resolveToken;
  let calls = 0;
  const send = createCustomerFcmTransport({...cfg, timeoutMs: 25, getAccessToken: () => new Promise(resolve => {resolveToken = resolve}), fetchImpl: async () => {calls++; return new Response("{}");}});
  assert.deepEqual(await send(device), {status:"configuration_required"});
  resolveToken("synthetic-late-access-token");
  await Promise.resolve();
  assert.equal(calls, 0);
});

test("provider-header deadline aborts the request and preserves uncertain delivery", async () => {
  let signal, calls = 0;
  const send = createCustomerFcmTransport({...cfg, timeoutMs:25, fetchImpl: async (_, options) => {
    calls++; signal=options.signal;
    return new Promise(() => {});
  }});
  assert.deepEqual(await send(device), {status:"unknown"});
  assert.equal(calls, 1);
  assert.equal(signal.aborted, true);
});

test("only complete bounded FCM error JSON can invalidate an installation", async () => {
  const unregistered = {error:{details:[{"@type":"type.googleapis.com/google.firebase.fcm.v1.FcmError",errorCode:"UNREGISTERED"}]}};
  for (const response of [
    new Response(JSON.stringify({...unregistered, padding:"x".repeat(17000)}),{status:404}),
    new Response(JSON.stringify(unregistered),{status:404,headers:{"content-length":"20000"}}),
    new Response(JSON.stringify({error:{details:{"0":unregistered.error.details[0]}}}),{status:404}),
    new Response(JSON.stringify(unregistered).slice(0,-1),{status:404}),
  ]) {
    assert.deepEqual(await createCustomerFcmTransport({...cfg,fetchImpl:async()=>response})(device),{status:"configuration_required"});
  }
});

test("stalled error body consumes the same deadline and is cancelled", async () => {
  let cancelled = false;
  let signal;
  const stream = new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('{"error":'));},cancel(){cancelled=true;}});
  const send = createCustomerFcmTransport({...cfg,timeoutMs:25,fetchImpl:async(_,options)=>{signal=options.signal;return new Response(stream,{status:404});}});
  assert.deepEqual(await send(device), {status:"configuration_required"});
  assert.equal(signal.aborted,true);
  assert.equal(cancelled,true);
});

test("success and retry responses discard unneeded bodies without reading them", async () => {
  for (const [status, expected] of [[200,"accepted"],[429,"retry_later"],[503,"retry_later"]]) {
    let cancelled = false;
    const stream = new ReadableStream({cancel(){cancelled=true;}});
    assert.deepEqual(await createCustomerFcmTransport({...cfg,fetchImpl:async()=>new Response(stream,{status})})(device), {status:expected});
    assert.equal(cancelled,true);
  }
});

test("wrong production identity and unreviewed staging fail before token or provider calls", async () => {
  let network = 0, token = 0;
  const create = (options) => createCustomerFcmTransport({
    ...cfg, ...options, getAccessToken:async()=>{token++;return "synthetic-test-access-token";},
    fetchImpl:async()=>{network++; return Response.json({});},
  });
  for (const options of [
    {projectId:"otya-hq",environment:"production",packageName:"com.otya.client"},
    {projectId:"otya-client-prod",environment:"production",packageName:"com.other.app"},
    {projectId:"otya-client-prod",environment:"staging",packageName:"com.otya.client",verifiedStagingProjectId:"otya-client-prod"},
    {projectId:"otya-client-stage-example",environment:"staging",packageName:"com.otya.client",verifiedStagingProjectId:undefined},
    {projectId:"otya-client-stage-example",environment:"staging",packageName:"com.otya.client",verifiedStagingProjectId:"otya-client-other"},
  ]) {
    assert.deepEqual(await create(options)({...device,...options}),{status:"configuration_required"});
  }
  assert.equal(token,0); assert.equal(network,0);
});

test("canonical production project and package target the direct FCM endpoint", async () => {
  let calls = 0;
  const config = { ...cfg, projectId:"otya-client-prod", environment:"production", verifiedStagingProjectId:undefined };
  const send = createCustomerFcmTransport({...config, fetchImpl:async (url, request)=>{
    calls++;
    assert.equal(url, "https://fcm.googleapis.com/v1/projects/otya-client-prod/messages:send");
    assert.equal(JSON.parse(request.body).message.android.restricted_package_name,"com.otya.client");
    return Response.json({});
  }});
  assert.deepEqual(await send({...device,projectId:config.projectId,environment:config.environment}),{status:"accepted"});
  assert.equal(calls,1);
});
