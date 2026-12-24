import assert from "node:assert/strict";
import test from "node:test";
import { createCustomerFcmTransport } from "../src/lib/customer-fcm-transport.mjs";

const cfg = { enabled: true, projectId: "otya-test-fixture", packageName: "com.example.otya_fixture", environment: "staging", getAccessToken: async () => "synthetic-test-access-token" };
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
    assert.equal(url,"https://fcm.googleapis.com/v1/projects/otya-test-fixture/messages:send");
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
