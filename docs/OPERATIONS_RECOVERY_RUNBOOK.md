# Otya production recovery runbook

**Current operational targets — 30 December 2026.** This is an operator procedure, not automatic recovery or approval to mutate production. The [runtime registry](architecture/platform-runtime-registry.json) and [backup automation](D1_BACKUP_AUTOMATION.md) own the dated evidence. Older runbook examples that treated the legacy core/auth databases as active are superseded.

| Recovery domain | Exact database | Retention role |
|---|---|---|
| OEnd | `otya-end-db` | Active production gateway and shared records |
| OID | `otya-id-db` | Active production identity and account security |
| O | `o-prod-db` | Active private intelligence state |
| Atlas | `opoint-prod-db` | Active private company and financial records |
| Legacy core | `otya-store-db` | Historical recovery only |
| Legacy identity | `otya-auth-db` | Historical recovery only |

Staging uses `oid-staging-db` and `opoint-staging-db`; never substitute these for production targets or expose production data in staging. OBackup has six production/legacy D1 bindings and three private R2 destinations. All six daily instances completed on both 29 and 30 December 2026 (12 complete, zero incomplete in the two-day query). These captures are bookmark evidence, not restore certification.

## Incident triage and safe decision gates

1. Identify affected service, exact database (if any), time, recent deployed version and operator. Separate code, credentials, queues/provider availability, asset delivery and database corruption.
2. Prefer a code rollback or scoped configuration repair for code/config regressions. Do not restore data merely because a service is unavailable.
3. For confirmed corruption, stop or fence the affected writers and record the last known-good bookmark/time, data-loss window, schema compatibility, recovery point, rollback/forward plan and post-restore invariants.
4. Require explicit target-specific approval before any destructive restore or remote schema change. Preserve account IDs, audit records, payment ledgers and ownership.
5. Never restore multiple databases together merely for convenience. Recovery of identity, financial, shared records, private AI, R2, queues, KV or providers must be separately justified.

For routine read-only Time Travel inspection, use the exact approved active database name and its actual Wrangler configuration. Do not perform a production restore to test a bookmark.

## Recovery evidence: native Time Travel versus portable SQL

**Native Time Travel** restores the selected source D1 database in place. It overwrites data to the reviewed point. A native bookmark is not a portable archive and cannot certify a restore into another database.

**Portable SQL recovery** requires a verified SQL export stored in private R2. The private OBackup Worker has the dedicated `D1_BACKUP_API_TOKEN` Secrets Store binding provisioned on 27 December; the credential has account-wide D1 Write scope and was issued with expiry on 26 January 2027. This observation confirms the binding, not credential usability or an export. Scheduled runs remain bookmark-only. Manual export must name exactly one approved target and use `mode: "sql-export"`, `confirm: "EXPORT"`. An export may temporarily make that source database unavailable, so schedule a separate approved maintenance window. Never log or export the credential.

For each separately approved portable recovery rehearsal:
1. Capture an SQL export for the exact source database and record source identity, time, byte count and SHA-256.
2. Store it only in the specified private backup destination; verify exact byte count and SHA-256 after read-back.
3. Import the verified SQL into a new, separately provisioned disposable database, never the live source. Use restricted infrastructure and preserve data confidentiality.
4. Verify migration ledger, schema objects, row counts and application-specific invariants without emitting personal data. For Atlas, reconcile ledger and payment totals and verify write fencing; for OID, verify account/session integrity without disclosing secrets.
5. Record source archive digest, target identity, elapsed restore time, tested application commit and validation outcome. Certify only that exact archive, never every database from one successful restore.

Current status: daily native bookmark capture verified; portable SQL archive and isolated production-data restore proof not yet certified. An older disposable fixture Time Travel test does not certify these six datasets.

## Production deployment and post-recovery acceptance

Use the approved release plan, exact candidate commit, exact rollback version and verified CI. The standard dependency-aware OEnd deployment also selects other services, so a code-only approval cannot be used to authorize that broader workflow. Review the live deploy plan and any repair/migration or credential steps before dispatch.

After an approved restore, test the affected domain first, then identity, role authorization, gateway/service bindings, Atlas membership/business invariants, public website, queues and notifications. Keep payment and SMS execution gated until reconciliation confirms no duplicate or ambiguous actions. Record the final evidence and release the writer fence only after acceptance.

This runbook does not authorize data export, destructive restore, database or bucket deletion, owner reset, credential rotation, financial execution or production migration.
