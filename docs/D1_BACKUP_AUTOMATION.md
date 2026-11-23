# Otya ecosystem production D1 recovery and backups

## Recovery layers and current status

Otya uses two recovery layers because D1 Time Travel and an exported SQL archive solve different problems.

1. **Native D1 Time Travel** is Cloudflare-managed point-in-time recovery. It is always enabled for databases on the production storage subsystem. Cloudflare Free supports restores up to 7 days; Workers Paid supports up to 30 days.
2. **R2 bookmark manifests** are small, private metadata records containing a verified D1 bookmark and an expiry estimate. They locate a restore point and retain evidence outside the database. They are not SQL data copies and do not extend Cloudflare's Time Travel retention.
3. **Full SQL exports into private R2** provide portable, longer-term archives. The D1 export REST API requires account-scoped D1 Write permission because it locks the database during export. Cloudflare does not allow this permission to be restricted to individual D1 database IDs.

All five pre-rename canonical databases and both older legacy databases had a read-only Time Travel bookmark verified (including the former `omy-play-prod-db`). The replacement `omy-prod-db` was created from the same 13-table schema and six application rows. It now has a fresh bookmark capture from 23 November 2026 (instance `manual-omy-prod-db-20261123-cutover`); the 831-byte R2 object was read back and its SHA-256 matched the recorded digest. The bookmark expires on 30 November 2026 and remains `restoreCertified: false` pending an isolated restore rehearsal. The account is on Workers Free, so native restore points remain available for up to 7 days.

## Database-to-bucket mapping and daily sequence

| Production database | Product/service | Private R2 destination | Daily UTC sequence |
|---|---|---|---|
| otya-end-db | OEnd | otya-core-backups | 1 — 04:00 dispatcher |
| otya-id-db | OID | otya-auth-backups | 2 |
| o-prod-db | O | otya-core-backups | 3 |
| opoint-prod-db | Opoint | otyapoint-backups | 4 |
| omy-prod-db | Omy | otya-core-backups | 5 |
| otya-store-db | Legacy Otya Core | otya-core-backups | 6 |
| otya-auth-db | Legacy Otya Auth | otya-auth-backups | 7 |
| omy-play-prod-db | Legacy Omy Play (rollback) | otya-core-backups | 8 |

The private Worker `obackup` is configured with eight native D1 bindings and three private R2 bindings (`OBACKUP_CORE`, `OBACKUP_IDENTITY`, `OBACKUP_OPOINT`), including both the new Omy database and the old Omy rollback database. Its Workflow is named `obackup`, uses class `OBackupWorkflow` and is bound to O through `OBACKUP_WORKFLOW`. It has no route, no workers.dev address and no preview hostname. Its Workflow has a concurrency limit of one. The previous Worker `otya-d1-backup` and Workflow are retained only as rollback sources until the new one completes its first scheduled capture.

## Manual recovery validation — 23 November 2026

Seven pre-existing databases had completed one manual Workflow bookmark capture; `omy-prod-db` now has a separate successful capture. The new Omy bookmark object and checksum have been verified by read-back. Each instance completed one bookmark step and each R2 object was retrieved independently; the SHA-256 digest of the retrieved object exactly matched the digest returned by the Workflow. The first initial test failed before any step because the REST API supplied JSON-text params; the resolver fix was merged as OEnd PR #356. The original failed zero-step instance is retained for audit.

All manifests remain `restoreCertified: false`. This does not certify a database restore; an isolated restore rehearsal is still required.

## Automatic scheduling on the Workers Free plan

Cloudflare rejected attempts to attach recurring Workflow-owned cron schedules with HTTP 403 `workflows.api.error.workflow.cron_requires_paid_plan`. No Workflow schedules are active.

The Free-plan design uses the existing O hourly Cron Trigger instead. At 04:00 UTC, O will call the private `OBACKUP_WORKFLOW` binding's `createBatch` API with eight deterministic daily instance IDs and database names. The backup Workflow concurrency limit of one queues the seven captures sequentially. The dispatcher consumes no additional Cron Trigger slot; it uses O's existing single hourly trigger.

This fallback is **source-prepared but not yet live**. It requires:
1. Merge the O dispatcher source/configuration PR.
2. Complete the staged transfer of the legacy `otya-next` cron triggers to O, without losing the hourly urgent review or daily/weekly reports.
3. Obtain an authorized O production deployment so the existing O hourly trigger executes the new dispatcher.
4. Verify the first scheduled 04:00 UTC run creates all eight OBackup Workflow instances and each writes a new R2 manifest with a matching SHA-256.

The legacy `otya-core`, `otya-next` and `otya-auth` Workers and their four dedicated queue consumers have been retired after their deployed bundles and queue configuration were archived. The canonical schedules now belong to O, OEnd and OID. Keep both legacy D1 databases in backup coverage until their contents, rollback needs and restore rehearsal have been reconciled.

## Bookmark-only mode (no D1 API token required)

For each target the Workflow:
1. Opens a D1 Sessions API session using `first-primary`.
2. Executes a read-only `SELECT 1` checkpoint and obtains `session.getBookmark()`.
3. Writes a manifest to the product's private R2 bucket with the bookmark, capture time, recovery window, expiry, database identity and restore command.
4. Verifies R2 head size/ETag, reads the object back and compares the exact content and SHA-256 digest.

This mode does not alter D1 rows, does not create a SQL dump and does not bypass D1 permissions. The manifest SHA-256 certifies the manifest file only, not database contents. The bookmark identifies a Cloudflare-managed Time Travel state whose retention remains governed by the account plan.

## Full SQL export mode (longer-term archive)

When a dedicated `D1_BACKUP_API_TOKEN` Secrets Store binding is approved and provisioned, the Worker can switch to its existing SQL export path. Cloudflare requires D1 Write for the export endpoint; that permission is account-wide, not database-specific, and the connected account-token API reports D1 Write as non-selectable. No D1 Write token has been created or stored.

Do not place D1 tokens in GitHub Actions, Wrangler plaintext variables, or public Workers. If the account owner provisions a dedicated expiring D1 Write token via an approved Cloudflare account-owner workflow, store it directly in the existing Workers-scoped Secrets Store and bind it only to this private Worker.

## Restore and retirement safety

To restore a database while the bookmark remains inside native retention, review its manifest and use the documented `wrangler d1 time-travel restore <database> --bookmark=<bookmark>` procedure. Restore is destructive and overwrites the target database. Never test against production. Rehearse against an isolated disposable database, validate migration ledger and critical application invariants, and record recovery time.

Keep all eight databases in backup coverage until the two legacy D1 databases have completed reconciliation and a successful isolated restore rehearsal is recorded. Do not remove legacy database resources or their rollback archives solely because the old Workers and queues have been retired.
