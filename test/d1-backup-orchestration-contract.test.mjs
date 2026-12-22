import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const workflow = read(".github/workflows/backup-core-auth-d1.yml");
const exporter = read("scripts/export-core-auth-d1.mjs");
const deploy = read(".github/workflows/deploy.yml");
const readiness = read(".github/workflows/operations-readiness.yml");
const packageJson = JSON.parse(read("package.json"));

test("the manually dispatched D1 SQL export covers every production data owner", () => {
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.equal(/^\s*schedule:/m.test(workflow), false, "SQL export stays manual until its dedicated token exists");
  assert.ok(workflow.includes("if: github.event_name == 'workflow_dispatch'"));
  assert.ok(!workflow.includes("github.event_name == 'schedule'"));
  for (const name of ["otya-end-db", "otya-id-db", "o-prod-db", "opoint-prod-db", "omy-prod-db", "omy-play-prod-db", "otya-store-db", "otya-auth-db"]) {
    assert.ok(exporter.includes(name) || workflow.includes(name), "backup target missing: " + name);
  }
  assert.ok(workflow.includes('name: "opoint-prod-db"'));
  assert.ok(workflow.includes('id: "06ded416-1ae9-4f28-b50a-d408317ad60c"'));
  assert.ok(workflow.includes("repository: OtyaHQ/Atlas-Otya"));
  assert.ok(!workflow.includes("repository: OtyaHQ/Omy"));
  assert.ok(workflow.includes("private/OPoint"));
  assert.equal(workflow.includes("${{ runner.temp }}/OtyaPoint"), false);
  for (const output of ["legacy_core_file", "legacy_auth_file", "legacy_omy_file"]) {
    assert.ok(workflow.includes("steps.export.outputs." + output));
  }
  assert.ok(workflow.includes("wrangler.obackup.toml"));
  assert.ok(workflow.includes("secrets.OTYA_CROSS_REPO_READ_TOKEN"));
  assert.ok(workflow.includes("persist-credentials: false"));
  assert.equal(workflow.includes("Omy_Play.git"), false);
  assert.ok(workflow.includes('d1 export omy-prod-db --remote --output "$BACKUP_FILE" --skip-confirmation --config "$GITHUB_WORKSPACE/wrangler.obackup.toml"'));
});

test("backup exports require a dedicated D1 Edit token, not the deployment token", () => {
  assert.ok(workflow.includes("secrets.OTYA_D1_BACKUP_API_TOKEN"));
  assert.ok(!workflow.includes("secrets.CLOUDFLARE_API_TOKEN"));
  assert.ok(workflow.includes("D1 Edit"));
});

test("all database snapshots are uploaded privately and verified by read-back", () => {
  for (const bucket of ["otya-core-backups", "otya-auth-backups", "otyapoint-backups"]) {
    assert.ok(workflow.includes(bucket), "private bucket missing: " + bucket);
  }
  assert.ok(workflow.includes("wrangler@4.175.0 r2 object put"));
  assert.ok(workflow.includes("wrangler@4.175.0 r2 object get"));
  assert.ok(workflow.includes('ACTUAL_SHA256="$(sha256sum "$VERIFY" | cut -d'));
  assert.ok(workflow.includes('ACTUAL_BYTES="$(wc -c < "$VERIFY" | tr -d'));
  assert.ok(workflow.includes('test "$ACTUAL_SHA256" = "$EXPECTED_SHA256"'));
  assert.ok(workflow.includes('test "$ACTUAL_BYTES" = "$EXPECTED_BYTES"'));
  assert.ok(exporter.includes("512 * 1024 * 1024"));
  assert.ok(workflow.includes("536870912"));
});


test("all OEnd Cloudflare workflows and D1 exports use the audited Wrangler baseline", () => {
  assert.equal(packageJson.devDependencies.wrangler, "4.175.0");
  for (const source of [workflow, exporter, deploy, readiness]) {
    assert.equal(source.includes("wrangler@4.159.0"), false);
  }
  assert.ok(workflow.includes("wrangler@4.175.0"));
  assert.ok(exporter.includes("wrangler@4.175.0"));
  assert.ok(deploy.includes("wrangler@4.175.0"));
  assert.ok(readiness.includes("wrangler@4.175.0"));
});

test("operations readiness uses verified read-only checkouts for diagnostics and requires dedicated authority", () => {
  assert.ok(readiness.includes("OTYA_CROSS_REPO_READ_TOKEN"));
  assert.ok(readiness.includes("repository: OtyaHQ/Atlas-Otya"));
  assert.ok(!readiness.includes("repository: OtyaHQ/Omy"));
  assert.ok(readiness.includes("d1 time-travel info omy-prod-db --config wrangler.obackup.toml"));
  assert.ok(readiness.includes("persist-credentials: false"));
  assert.equal(readiness.includes("Omy_Play.git"), false);
  assert.ok(readiness.includes("PRODUCT_TIME_TRAVEL"));
  assert.ok(readiness.includes("node scripts/check-cross-repo-access.mjs"));
  assert.equal(readiness.match(/if: steps\.cross_repo_access\.outputs\.ready == 'true'/g)?.length, 2);
  assert.equal(readiness.match(/token: \$\{\{ secrets\.OTYA_CROSS_REPO_READ_TOKEN \|\| github\.token \}\}/g)?.length, 1);
  assert.ok(readiness.includes('CROSS_REPO_ACCESS: ${{ steps.cross_repo_access.outputs.release_ready }}'));
  assert.ok(readiness.includes('if [ "$CROSS_REPO_ACCESS" != true ] || [ "$CROSS_REPO_DIAGNOSTICS" != true ]; then'));

  assert.ok(readiness.includes("if: always()"));
});


test("all manual SQL archive uploads and read-backs use the private OBackup R2 bindings", () => {
  const commands = workflow.split("\n").filter(line =>
    line.includes("wrangler@4.175.0 r2 object put") ||
    line.includes("wrangler@4.175.0 r2 object get")
  );
  assert.ok(commands.length >= 16, "all active and legacy R2 upload/read-back operations must be covered");
  for (const command of commands) {
    assert.ok(command.includes('--config "$GITHUB_WORKSPACE/wrangler.obackup.toml"'), command);
  }
  const backupConfig = read("wrangler.obackup.toml");
  for (const bucket of ["otya-core-backups", "otya-auth-backups", "otyapoint-backups"]) {
    assert.ok(backupConfig.includes('bucket_name = "' + bucket + '"'));
  }
  assert.equal(workflow.includes("--config wrangler.toml"), false);
});
