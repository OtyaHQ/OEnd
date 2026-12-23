import test from "node:test";
import assert from "node:assert/strict";
import { readPublicConfig } from "../src/config.js";

test("defaults to the existing Otya ecosystem compatibility profile", () => {
  const config = readPublicConfig({});
  assert.equal(config.deploymentProfile, "otya_ecosystem");
  assert.equal(config.productName, "Atlas");
  assert.equal(config.tagline, "The Atlas business workspace.");
});

test("rejects the retired customer-owned installation profile", () => {
  assert.throws(() => readPublicConfig({ OWEB_CONFIG: { deploymentProfile: "customer_owned" } }), /external-company installations are not supported/);
});

test("rejects unknown and shared multi-customer SaaS deployment profiles", () => {
  for (const deploymentProfile of ["shared_customer_saas", "public_portal", "otya_portal", "other"]) {
    assert.throws(
      () => readPublicConfig({ OWEB_CONFIG: { deploymentProfile } }),
      /deploymentProfile must be otya_ecosystem/
    );
  }
});

test("public configuration is limited to display/profile metadata", () => {
  const config = readPublicConfig({
    OWEB_CONFIG: {
      deploymentProfile: "otya_ecosystem",
      productName: "Opoint"
    }
  });
  assert.equal(config.productName, "Atlas"); // legacy cached name cannot change branding
  assert.equal("opointApiBaseUrl" in config, false);
  assert.equal("databaseUrl" in config, false);
  assert.equal("apiToken" in config, false);
  assert.equal("sessionToken" in config, false);
});
