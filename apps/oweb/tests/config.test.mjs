import test from "node:test";
import assert from "node:assert/strict";
import { readPublicConfig } from "../src/config.js";

test("defaults to the existing Otya ecosystem compatibility profile", () => {
  const config = readPublicConfig({});
  assert.equal(config.deploymentProfile, "otya_ecosystem");
  assert.equal(config.productName, "Opoint");
  assert.equal(config.tagline, "The Opoint browser workspace.");
});

test("accepts the independently installed customer-owned Opoint profile", () => {
  const config = readPublicConfig({
    OWEB_CONFIG: {
      deploymentProfile: "customer_owned",
      productName: "Opoint",
      tagline: "Your business workspace."
    }
  });
  assert.equal(config.deploymentProfile, "customer_owned");
  assert.equal(config.productName, "Opoint");
});

test("rejects unknown and shared multi-customer SaaS deployment profiles", () => {
  for (const deploymentProfile of ["shared_customer_saas", "public_portal", "otya_portal", "other"]) {
    assert.throws(
      () => readPublicConfig({ OWEB_CONFIG: { deploymentProfile } }),
      /deploymentProfile must be either/
    );
  }
});

test("public configuration is limited to display/profile metadata", () => {
  const config = readPublicConfig({
    OWEB_CONFIG: {
      deploymentProfile: "customer_owned",
      productName: "Opoint"
    }
  });
  assert.equal("opointApiBaseUrl" in config, false);
  assert.equal("databaseUrl" in config, false);
  assert.equal("apiToken" in config, false);
  assert.equal("sessionToken" in config, false);
});
