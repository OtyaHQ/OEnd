import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
test("customer app title and new Android runner use Otya and the reviewed package target", () => {
  assert.match(read("apps/otya-client/lib/main.dart"), /title: 'Otya Client',/);
  const workflow = read(".github/workflows/otya-client-ci.yml");
  assert.match(workflow, /--project-name=client --org=com.otya --platforms=android/);
  assert.match(workflow, /android:label="Otya Client"/);
  assert.match(read("apps/otya-client/pubspec.yaml"), /name: otya_client/);
  assert.match(read("apps/otya-client/pubspec.yaml"), /^version: 1\.0\.0\+2$/m);
});
test("current Atlas presentation and compatibility names remain distinct", () => {
  assert.match(read("apps/oweb/oweb.config.js"), /productName: "Atlas"/);
  assert.match(read("apps/oweb/README.md"), /productName: "Atlas"/);
  assert.match(read("public/manifest.json"), /"name": "Otya"/);
  assert.match(read("docs/architecture/ECOSYSTEM_NAMING_STANDARD.md"), /OtyaHQ\/Atlas-Otya/);
  assert.match(read("docs/operations/RESOURCE_NAMING_AND_MIGRATION.md"), /Current naming notice/);
});
