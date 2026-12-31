# Guarded OEnd code-only release

The coordinated production deployment's `oend` selection intentionally deploys dependency services (OID, O and OBackup) and may repair the identity schema, update secrets, triggers or KV. Do not use that selection for a code-only approval.

The manual **Deploy reviewed OEnd code only** workflow takes a reviewed full main-ancestor commit, the exact currently active OEnd version and `DEPLOY-OEND-CODE`. It builds without deployment credentials, uploads one version with existing resources, compares all binding names/types/resource identifiers and runtime configuration to the previous version, then rechecks the active version before promotion. The one known optional, absent internal AI assistance binding is omitted from the temporary upload configuration; all other differences fail closed. It never sets secrets, runs D1 migrations, synchronizes KV or explicitly updates routes, triggers, queues or other Workers. Existing credentials remain server-side.

A failed post-deploy smoke check rolls back only if the candidate is still the single active version. If any concurrent version has appeared, stop for operator review. Version rollback does not roll back data changes caused by ordinary traffic. The workflow is not a substitute for backup and restore tests.

After a successful reviewed retirement deployment, record `OTYA_V1_MEDIA_RETIREMENT_DEPLOYED=true` in the repository's Actions variables so independent live probes test 410. Record the source commit, previous and candidate version IDs, and workflow run. If rolling back to the pre-retirement version, also reset that baseline. No credentials or customer information belong in the record.
