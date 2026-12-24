import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
test("AWS scope rejects other payment routes and legacy webhook activation", () => {
  const server = read("../src/server.ts");
  assert.match(server, /const providerSchema = z\.enum\(\["mtn", "airtel"\]\)/);
  assert.match(server, /app\.post\("\/webhooks\/interswitch", async \(_request, reply\) => reply\.code\(404\)/);
  assert.doesNotMatch(server, /\/api\/disburse|kind:\s*"disbursement"|validatePayee\(|PAYMENT_DISBURSEMENTS_ENABLED/);
  const config = read("../src/config.ts");
  assert.match(config, /config\.SMS_ENABLED \|\| config\.WEBHOOK_INTERSWITCH_MODE !== "disabled"/);
  const env = read("../.env.example");
  assert.doesNotMatch(config + env, /PAYMENT_DISBURSEMENTS_ENABLED|MAX_DISBURSEMENT_UGX|MTN_DISBURSEMENT_SUBSCRIPTION_KEY/);
  assert.doesNotMatch(read("../src/providers.ts"), /validatePayee|disburse\(/);
  assert.match(read("../src/store.ts"), /export type OperationKind = "collection" \| "sms";/);
  for (const flag of ["PAYMENT_COLLECTIONS_ENABLED", "SMS_ENABLED"]) {
    assert.ok(env.split("\n").includes(flag + "=false"));
  }
  assert.match(read("../src/worker.ts"), /provider_adapter_not_accepted/);
});

test("EC2 foundation has no inbound association, no user data, encrypted EBS and IMDSv2", () => {
  const template = JSON.parse(read("../deploy/aws/connector-foundation.json"));
  const { ConnectorSecurityGroup, ConnectorInstance, ConnectorEip } = template.Resources;
  assert.deepEqual(ConnectorSecurityGroup.Properties.SecurityGroupIngress, []);
  assert.equal(ConnectorInstance.Properties.NetworkInterfaces[0].AssociatePublicIpAddress, false);
  assert.equal(ConnectorInstance.Properties.MetadataOptions.HttpTokens, "required");
  assert.equal(ConnectorInstance.Properties.BlockDeviceMappings[0].Ebs.Encrypted, true);
  assert.equal(ConnectorInstance.Properties.UserData, undefined);
  assert.equal(ConnectorEip.DeletionPolicy, "Retain");
  assert.ok(!Object.values(template.Resources).some((resource: unknown) =>
    (resource as { Type: string }).Type === "AWS::EC2::EIPAssociation"));
});

test("backup shell script parses without any connection", () => {
  const result = spawnSync("bash", ["-n"], { input: read("../deploy/backup-connector.sh") });
  assert.equal(result.status, 0);
});

test("backup uses encrypted output only and removes partial output on dump failure (mock tools)", () => {
  const root = mkdtempSync(join(tmpdir(), "connector-backup-test-"));
  try {
    const bin = join(root, "bin"), out = join(root, "out");
    mkdirSync(bin); mkdirSync(out, { mode: 0o700 });
    writeFileSync(join(bin, "pg_dump"), '#!/bin/bash\nprintf mock-dump\nexit "${MOCK_DUMP_STATUS:-0}"\n', { mode: 0o700 });
    // Fake gpg drains input and writes synthetic ciphertext; never uses a real key.
    writeFileSync(join(bin, "gpg"), '#!/bin/bash\nwhile [[ "$1" != --output ]]; do shift; done\nshift\ncat >/dev/null\nprintf mock-ciphertext > "$1"\n', { mode: 0o700 });
    const script = fileURLToPath(new URL("../deploy/backup-connector.sh", import.meta.url));
    const env = { ...process.env, PATH: bin + ":" + process.env.PATH, PGSERVICE: "otya_connector_backup" };
    const args = [script, out, "A".repeat(40)];
    assert.equal(spawnSync("bash", args, { env }).status, 0);
    const entries = readdirSync(out);
    assert.equal(entries.length, 1);
    const entry = entries[0];
    assert.ok(entry);
    assert.deepEqual(readdirSync(join(out, entry)).sort(), ["SHA256SUMS", "connector.dump.gpg"]);
    assert.notEqual(spawnSync("bash", args, { env: { ...env, MOCK_DUMP_STATUS: "1" } }).status, 0);
    assert.deepEqual(readdirSync(out), entries);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
