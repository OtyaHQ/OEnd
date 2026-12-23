#!/usr/bin/env bash
# No deployment, credentials, cloud API calls or production data.
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
if [[ $# != 1 || ! -d "$1/backend/portable" ]]; then
  echo "Usage: bash scripts/rehearse-portable-ecosystem.sh /path/to/reviewed/Atlas-Otya" >&2
  exit 2
fi
ATLAS_SOURCE_ROOT="$(cd -- "$1" && pwd -P)"
export ATLAS_SOURCE_ROOT
cd "$ROOT"
node --test auth-worker/test/portable-identity-host.test.mjs auth-worker/test/portable-oid-runtime.test.mjs test/connector-status-client.test.mjs test/portable-mobile-provider-evidence.test.mjs test/portable-manifest-bucket.test.mjs test/portable-manifest-jobs.test.mjs test/portable-email-oid.test.mjs test/portable-inbound-mail.test.mjs test/portable-private-records.test.mjs test/portable-oid-recovery.test.mjs test/portable-customer-records-api.test.mjs test/portable-customer-stack-recovery.test.mjs test/portable-customer-backup-vault.test.mjs test/portable-mail-relay-operator.test.mjs test/portable-customer-operator.test.mjs test/portable-customer-browser.test.mjs test/portable-customer-host.test.mjs
node --test "$ATLAS_SOURCE_ROOT/backend/test/portable-sqlite-rehearsal.test.mjs"
node --test test/portable-ecosystem-rehearsal.test.mjs test/portable-oend-oid-atlas.test.mjs test/portable-atlas-web-client.test.mjs test/portable-acceptance.test.mjs

