import test from "node:test";
import assert from "node:assert/strict";
import { createCustomerFcmAccessTokenPort, CUSTOMER_FCM_CREDENTIAL_NAMES } from "../src/lib/customer-fcm-credentials.mjs";

const projectId = "otya-client-test";
const verifiedStagingProjectId = projectId;
const productionProjectId = "otya-client-prod";
const environment = "staging";
const request = { projectId, environment };
const credential = (overrides = {}) => JSON.stringify({
  type: "service_account", project_id: projectId,
  client_email: "synthetic-sender@" + projectId + ".iam.gserviceaccount.com",
  private_key: "-----BEGIN PRIVATE KEY-----\nSYNTHETIC-NOT-A-REAL-KEY\n-----END PRIVATE KEY-----",
  token_uri: "https://oauth2.googleapis.com/token", ...overrides,
});
test("uses only the dedicated staging Secrets Store binding and narrow messaging scope", async () => {
  let reads = 0, exchanges = 0;
  const env = {
    [CUSTOMER_FCM_CREDENTIAL_NAMES.staging]: { get: async () => { reads++; return credential(); } },
    [CUSTOMER_FCM_CREDENTIAL_NAMES.production]: { get: async () => assert.fail("production secret read") },
    FCM_SERVICE_ACCOUNT_JSON: { get: async () => assert.fail("legacy secret read") },
  };
  const get = createCustomerFcmAccessTokenPort({ env, projectId, environment, verifiedStagingProjectId, exchangeGoogleToken: async (raw, scopes) => {
    exchanges++; assert.equal(raw, credential()); assert.deepEqual(scopes, ["https://www.googleapis.com/auth/firebase.messaging"]);
    return "synthetic-oauth-token";
  } });
  assert.equal(await get(request), "synthetic-oauth-token");
  assert.equal(reads, 1); assert.equal(exchanges, 1);
});
test("keeps production separate and refuses project/environment mismatch before reading secrets", async () => {
  const env = { [CUSTOMER_FCM_CREDENTIAL_NAMES.production]: { get: async () => assert.fail("secret read") } };
  const exchangeGoogleToken = async () => assert.fail("token exchange");
  const get = createCustomerFcmAccessTokenPort({ env, projectId, environment: "production", exchangeGoogleToken });
  await assert.rejects(get(request), /configuration required/);
  await assert.rejects(get({projectId:"other-project",environment:"production"}), /configuration required/);
  const legacy = createCustomerFcmAccessTokenPort({env,projectId:"otya-player",environment:"production",exchangeGoogleToken});
  await assert.rejects(legacy({projectId:"otya-player",environment:"production"}), /configuration required/);
});
test("missing, wrong-project or malformed credentials fail closed without disclosing details", async () => {
  const exchangeGoogleToken = async () => assert.fail("token exchange");
  for (const raw of [null,"not-json",credential({project_id:"wrong-project"}),credential({client_email:"synthetic-sender@wrong-project.iam.gserviceaccount.com"}),credential({token_uri:"https://example.invalid/token"}),credential({private_key:"not-a-key"})]) {
    const get = createCustomerFcmAccessTokenPort({env:{[CUSTOMER_FCM_CREDENTIAL_NAMES.staging]:raw,FCM_SERVICE_ACCOUNT_JSON:credential()},projectId,environment,verifiedStagingProjectId,exchangeGoogleToken});
    await assert.rejects(get(request), { message: "Otya Client FCM credential unavailable" });
  }
});
test("accepts only its production secret for production and sanitizes exchange failure", async () => {
  const productionCredential = credential({project_id:productionProjectId, client_email:"synthetic-sender@" + productionProjectId + ".iam.gserviceaccount.com"});
  const env = { [CUSTOMER_FCM_CREDENTIAL_NAMES.production]:productionCredential, [CUSTOMER_FCM_CREDENTIAL_NAMES.staging]:{get:async()=>assert.fail("staging secret read")} };
  let calls = 0;
  const get = createCustomerFcmAccessTokenPort({env,projectId:productionProjectId,environment:"production",exchangeGoogleToken:async(raw, scopes)=>{
    calls++;
    assert.equal(raw, productionCredential);
    assert.deepEqual(scopes, ["https://www.googleapis.com/auth/firebase.messaging"]);
    throw new Error("synthetic private provider error");
  }});
  await assert.rejects(get({projectId:productionProjectId,environment:"production"}), {message:"Otya Client FCM credential unavailable"});
  assert.equal(calls,1);
});

test("wrong production project cannot read a matching but unintended credential", async () => {
  let reads = 0, exchanges = 0;
  const get = createCustomerFcmAccessTokenPort({
    env: { [CUSTOMER_FCM_CREDENTIAL_NAMES.production]: { get: async () => { reads++; return credential(); } } },
    projectId, environment: "production", exchangeGoogleToken: async () => { exchanges++; return "synthetic-token"; },
  });
  await assert.rejects(get({ projectId, environment: "production" }), /configuration required/);
  assert.equal(reads, 0);
  assert.equal(exchanges, 0);
});
test("unreviewed staging and production-as-staging cannot resolve a credential", async () => {
  let reads = 0;
  const env = { [CUSTOMER_FCM_CREDENTIAL_NAMES.staging]: { get: async () => { reads++; return credential(); } } };
  for (const options of [
    {projectId, environment:"staging"},
    {projectId, environment:"staging", verifiedStagingProjectId:"otya-client-other"},
    {projectId:"otya-client-prod", environment:"staging", verifiedStagingProjectId:"otya-client-prod"},
    {projectId:"otya-hq", environment:"staging", verifiedStagingProjectId:"otya-hq"},
  ]) {
    const get = createCustomerFcmAccessTokenPort({env, ...options, exchangeGoogleToken: async()=>assert.fail("token exchange")});
    await assert.rejects(get({projectId:options.projectId,environment:options.environment}), /configuration required/);
  }
  assert.equal(reads, 0);
});
