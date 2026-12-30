# OBackup — Otya ecosystem production D1 recovery and backups

> **Current evidence — 30 December 2026:** Live Worker bindings and database inventory confirm six OBackup targets: OEnd, OID, O, Atlas, legacy core and legacy identity. The two retired non-business D1 databases are no longer listed. The 29 and 30 December daily batches each contain six completed instances; this verifies current scheduled bookmark capture, not SQL export or restore certification. The private dedicated export credential binding exists; scheduled exports remain disabled. Use the [current recovery runbook](OPERATIONS_RECOVERY_RUNBOOK.md) for the exact targets and approval gates.

The November and earlier December eight-target observations below are historical evidence, not current provisioning, scheduling or deletion instructions. Do not use their old database names for active recovery.

> **26 December 2026 retirement checkpoint:** The historical eight-database results below remain evidence, not the desired future inventory. After the six-target release, capture/export coverage is limited to OEnd, Otya ID, O, Atlas, legacy Core and legacy Auth. The retired Omy Worker has been deleted. Its two databases contained six seed/configuration rows each and no customer rows; do not delete either until the deployed dispatcher and OBackup have removed their bindings and recovery checks pass. Legacy Core/Auth audit history and private historical archives are retained. Native Time Travel was rehearsed on a disposable database in November; portable production archives remain uncertified.

## Recovery layers and current status

Otya uses two recovery layers because D1 Time Travel and an exported SQL archive solve different problems.

1. **Native D1 Time Travel** is Cloudflare-managed point-in-time recovery. It is always enabled for databases on the production storage subsystem. Cloudflare Free supports restores up to 7 days; Workers Paid supports up to 30 days.
2. **R2 bookmark manifests** are small, private metadata records containing a verified D1 bookmark and an expiry estimate. They locate a restore point and retain evidence outside the database. They are not SQL data copies and do not extend Cloudflare's Time Travel retention.
3. **Full SQL exports into private R2** provide portable, longer-term archives. The D1 export REST API requires account-scoped D1 Write permission because it locks the database during export. Cloudflare does not allow this permission to be restricted to individual D1 database IDs.

On 23 November 2026, the deployed `obackup` Workflow completed a first capture for all eight configured databases, including the replacement `omy-prod-db`. Each of the eight instances reached `complete`; the Worker wrote its private R2 bookmark manifest and passed upload-size, R2 HEAD size/ETag, GET read-back and SHA-256 equality checks. The account is on Workers Free, so native restore points remain available for up to 7 days. These captures are bookmark manifests, not SQL exports, and every manifest remains `restoreCertified: false`.

The first scheduled daily dispatcher run was verified on **24 November 2026 at 04:00 UTC**. Cloudflare reported eight deterministic `obackup` instances (`o-backup-2026-11-24-*`): OEnd, OID, O, Opoint, Omy, legacy Omy Play, legacy Otya Core and legacy Otya Auth. All eight reached `complete`; the account-level Workflow summary reported 16 completed, zero errored, zero queued and zero running instances. Each per-database capture step succeeded and emitted a Time Travel bookmark manifest to the expected private R2 key. All eight outputs still correctly report `restoreCertified: false`.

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
| omy-play-prod-db | Omy Play legacy source database (archive only) | otya-core-backups | 8 |

`obackup` is the deployed canonical recovery Worker and owns the eight D1 bindings and three private R2 destinations listed above. Its Workflow is named `obackup` with class `OBackupWorkflow`. Following the successful eight-database first capture and R2 read-after-write/SHA-256 verification on 23 November 2026, the legacy `otya-d1-backup` Worker and its Workflow were retired. The legacy D1 databases and R2 buckets were not deleted. `obackup` has no public route, workers.dev address or preview hostname.

## Manual recovery validation — 23 November 2026

All eight configured databases completed their first OBackup Workflow instance on 23 November 2026: OEnd, OID, O, Opoint, Omy, legacy Omy Play, legacy Otya Core and legacy Otya Auth. Every instance reached `complete`; each R2 manifest was retrieved and its content SHA-256 matched the capture digest. The earlier failed zero-step instance in the legacy Workflow remains part of the Cloudflare execution history.

All manifests remain `restoreCertified: false`. This does not certify a database restore; an isolated restore rehearsal is still required. The pre-rename `omy-play` Worker has been removed; its legacy D1 source database and R2 objects remain archived data, not a rollback runtime. Worker retirement does not authorize deletion of those data archives.

## Automatic scheduling on the Workers Free plan

Cloudflare rejected attempts to attach recurring Workflow-owned cron schedules with HTTP 403 `workflows.api.error.workflow.cron_requires_paid_plan`. No Workflow schedules are active.

The Free-plan design uses the existing O hourly Cron Trigger instead. At 04:00 UTC, O will call the private `OBACKUP_WORKFLOW` binding's `createBatch` API with eight deterministic daily instance IDs and database names. The OBackup Workflow concurrency limit of one queues the eight captures sequentially. The dispatcher consumes no additional Cron Trigger slot; it uses O's existing single hourly trigger.

The O dispatcher is deployed in O's existing hourly Cron Trigger configuration and the `OBACKUP_WORKFLOW` binding points to `obackup`. Its daily batch dispatch is configured for 04:00 UTC and uses eight deterministic instance IDs. The manual eight-instance run on 23 November verified the Workflow and manifest path. The first scheduled dispatcher run completed successfully at 04:00 UTC on 24 November 2026, and all eight expected instances were checked directly in Cloudflare. This verifies the first automated cycle; continue monitoring subsequent daily cycles.

The legacy `otya-core`, `otya-next` and `otya-auth` Workers and their four dedicated queue consumers have been retired after their deployed bundles and queue configuration were archived. The canonical schedules now belong to O, OEnd and OID. Keep the legacy D1 databases in backup coverage until their contents, retention requirements and isolated restore rehearsal have been reconciled. Their presence does not imply that a legacy Worker remains available for rollback.

## Bookmark-only mode (no D1 API token required)

For each target the Workflow:
1. Opens a D1 Sessions API session using `first-primary`.
2. Executes a read-only `SELECT 1` checkpoint and obtains `session.getBookmark()`.
3. Writes a manifest to the product's private R2 bucket with the bookmark, capture time, recovery window, expiry, database identity and restore command.
4. Verifies R2 head size/ETag, reads the object back and compares the exact content and SHA-256 digest.

This mode does not alter D1 rows, does not create a SQL dump and does not bypass D1 permissions. The manifest SHA-256 certifies the manifest file only, not database contents. The bookmark identifies a Cloudflare-managed Time Travel state whose retention remains governed by the account plan.

## Full SQL export mode (longer-term archive)

27 December 2026: with owner approval, a dedicated account-scoped D1 Write token was provisioned directly into the existing Workers-scoped Secrets Store. The token expires on 26 January 2027 UTC. R2 access uses the existing private bucket bindings, not API permissions. Scheduled runs remain bookmark-only even with this token bound. SQL export requires a manual workflow payload with the exact target databaseName, mode: "sql-export" and confirm: "EXPORT". Execute one at a time within an approved maintenance window. Cloudflare requires account-wide D1 Write permission, not database-specific permission.

Do not place D1 tokens in GitHub Actions, Wrangler plaintext variables, or public Workers. If the account owner provisions a dedicated expiring D1 Write token via an approved Cloudflare account-owner workflow, store it directly in the existing Workers-scoped Secrets Store and bind it only to this private Worker.

## Direct D1 SQL export endpoint check — 23 November 2026

A read-only Cloudflare control-plane check was run against the live `opoint-prod-db` D1 database:

- The connected Cloudflare account session successfully started a D1 SQL export in D1-compatible format.
- The export task reached `complete` and Cloudflare returned a signed download URL with a one-hour lifetime.
- The signed URL was not downloaded or copied into `otyapoint-backups`; the Cloudflare API connector's request helper only targets the Cloudflare API origin and could not fetch the external signed R2 URL.
- No durable SQL object was written to the backup bucket, no D1 rows were changed, and no new runtime token or GitHub secret was created.

This proves that the connected account session can invoke the D1 export operation, but it does **not** prove durable SQL backup or restore. Do not count this temporary export task as a backup. The next implementation must transfer the export to the private product backup bucket through a trusted Cloudflare-side path, verify the stored object's size and digest, and perform a disposable-D1 import/restore rehearsal.

At the time of this historical 23 November test, no standalone credential had been provisioned; the test used the existing connected Cloudflare session.

## Disposable D1 Time Travel restore rehearsal — 24 November 2026

A controlled restore rehearsal was completed against a temporary disposable D1 database named `otya-backup-restore-test-20261124`:

1. Created a fixture table and inserted one pre-bookmark row.
2. Captured a native D1 Time Travel bookmark.
3. Inserted a second row after the bookmark and verified both rows were present.
4. Restored the disposable database to the captured bookmark.
5. Queried the fixture table and confirmed only the original pre-bookmark row remained.
6. Deleted the temporary database after the verification completed.

The rehearsal passed. No production database, production bookmark, user record, R2 backup object, Worker binding or production schedule was changed.

**Scope:** this validates the native D1 Time Travel restore command against the disposable database created for that rehearsal. It does not restore any of the eight production databases, and it does not certify any of their daily manifests.

### Interpret the evidence correctly

There are two distinct recovery products, and they must not share one certification claim:

1. **Native D1 Time Travel bookmark.** This is a point-in-time recovery reference for the *same source D1 database*. Restoring it is destructive and rewinds that database in place. It is suitable for a genuine data/schema incident when the affected source database and restore point are known. It is not a portable backup, cannot be used to create a disposable clone of that production database, and must never be tested against production.
2. **Portable SQL archive.** This is a separately exported SQL data file stored in private R2. It can be imported into a separately created disposable D1 database for an isolated recovery rehearsal. Only this path can prove that the archived data can be transferred and restored into a different database.

The 24-November rehearsal proves that a bookmark can rewind its own disposable source database. It does not prove that any production bookmark can be replayed on another database. Keep all eight production bookmark manifests at `restoreCertified: false`. Their R2 size/ETag/SHA-256 read-back proves the integrity of the small manifest object, not the integrity or portability of the underlying database contents.

### Portable SQL archive gate

SQL export is explicitly manual-only. The dedicated credential was provisioned on 27 December; scheduled captures remain bookmark-only. Cloudflare requires account-wide D1 Write permission for the export endpoint; that permission is not scoped to one database.

Do not create that credential as part of routine prototype work. Before enabling portable SQL archives, require a separate owner risk decision that accepts the account-wide permission and export-time database unavailability. If approved later:

- provision a dedicated, expiring credential directly into the private OBackup Worker's Secrets Store binding; never place it in GitHub Actions, source, logs or Wrangler plaintext;
- export one database at a time, preferably outside the busiest period, because the D1 export operation can make that database unavailable while the export runs;
- write the SQL file only to that database's private R2 backup destination; record source database ID, export bookmark/time, format, byte count and SHA-256;
- read the object back and verify its exact size and SHA-256 before treating the archive as captured;
- import the SQL file into a newly created disposable D1 with `wrangler d1 execute <disposable-database> --remote --file=<verified-archive.sql>`;
- verify the migration ledger, expected tables/indexes/triggers, row counts and application-specific invariants without copying production PII into logs or test reports;
- record the source archive digest, disposable target ID, import/build version, elapsed restore time and validation outcome. Certify only that exact archive and source database; do not set a global flag for all eight databases from one successful rehearsal.

A production archive is not restore-certified until export-to-R2 and disposable import rehearsal independently succeed. This runbook alone does not authorize a production export or a new credential.

## Restore and retirement safety

For an actual incident, a native Time Travel restore is an in-place, destructive operation. Review the exact database, affected time window, bookmark expiry, expected data loss, schema compatibility and post-restore validation plan. The command is never a test command:

```bash
npx wrangler d1 time-travel restore <source-database> --bookmark=<reviewed-bookmark>
```

Never run that command against a production database as part of certification. For a portable restore rehearsal, export to a verified private SQL archive first, then import that file into a newly created disposable D1 as described above.

Keep all eight databases in backup coverage until the two legacy D1 databases have completed reconciliation and their required recovery evidence is recorded. Do not remove legacy database resources or rollback archives solely because old Workers and queues have been retired. The old `otya-d1-backup` runtime is retired; the eight D1 databases and three private R2 backup destinations remain in OBackup coverage.

## Live scheduled verification — 26 November 2026

The scheduled dispatcher was checked directly in the Cloudflare Workflow API on 26 November 2026. All eight expected instances created at approximately 04:00 UTC reached `complete`. Each instance's only capture step completed successfully with one successful attempt and no reported error.

| Workflow instance | Database | Capture result |
|---|---|---|
| `o-backup-2026-11-26-oend` | `otya-end-db` | Complete |
| `o-backup-2026-11-26-oid` | `otya-id-db` | Complete |
| `o-backup-2026-11-26-o` | `o-prod-db` | Complete |
| `o-backup-2026-11-26-opoint` | `opoint-prod-db` | Complete |
| `o-backup-2026-11-26-omy` | `omy-prod-db` | Complete |
| `o-backup-2026-11-26-legacy-omy` | `omy-play-prod-db` | Complete |
| `o-backup-2026-11-26-legacy-core` | `otya-store-db` | Complete |
| `o-backup-2026-11-26-legacy-auth` | `otya-auth-db` | Complete |

Each capture-step output returned the expected private R2 manifest key under `time-travel/<database>/2026-11-26/`, a manifest byte count, ETag and SHA-256 digest, the D1 bookmark and its recovery-expiry timestamp. The capture implementation verifies R2 HEAD size/ETag and reads the manifest back to compare its exact content and SHA-256. The Workflow summary at inspection reported 32 total completed instances and zero queued, running or errored instances.

This is evidence of successful scheduled bookmark capture for all eight configured databases on 26 November. It does **not** turn the manifests into SQL exports or certify a production restore: each run output explicitly returns `restoreCertified: false`. The 24 November disposable-D1 rehearsal validates the restore procedure only against that disposable database. Continue daily monitoring and complete separately approved isolated restore rehearsals and application-level integrity checks for each production database. Keep legacy databases and their recovery coverage until the data-retention and reconciliation gates are closed.

This earlier checkpoint preceded the 27 December approval and provisioning. Do not store a broad D1 Write token in GitHub Actions as a shortcut.


### Manual SQL archive runner coverage (review before enabling)

The manual archive workflow uses the canonical OBackup configuration to export all six configured production and retained legacy databases. The backup job is restricted to an explicit main-branch dispatch in the production environment. Pull requests and ordinary pushes only validate source. There is no cross-repository checkout or read-token requirement for backup exports.

Each SQL file is capped at 512 MiB, uploaded to its designated private R2 bucket and read back for exact byte-count and SHA-256 comparison. The existing dedicated backup-token preflight remains fail-closed. Do not provision or broaden a credential without the separate owner risk decision described above. No deployment credential fallback is permitted. Prefer the private Worker credential path where approved; the manual runner is an alternative requiring explicit approval of its credential custody.

The December 22, 2026 ecosystem SQL archive attempt failed at credential preflight before exporting any database. The separate Atlas SQL archive workflow reported a successful export and checksum verification on that date. Neither establishes ecosystem restore certification. This change is source-only: no production export, migration, archive deletion or restore has been performed. Complete isolated import/restore and application-level integrity checks before certifying any recovery path.

### Shared Worker manifest integrity

The native bookmark and optional portable SQL Worker paths use the same manifest
writer. Both require matching upload and HEAD sizes/ETags, a conditional GET with
the expected ETag, and exact UTF-8 JSON content/SHA-256 read-back before reporting
success. The portable Worker streams the SQL archive with a declared length, hashes the source stream, conditionally reads the stored object back and verifies the exact SHA-256 as well as byte count and ETag. Archive SHA-256 and JSON manifest SHA-256 are reported separately; the archive is still not restore-certified. The manual archive runner's separate SQL-content SHA-256 verification is unchanged.

An automated synthetic SQLite rehearsal checks an isolated in-memory import,
database integrity, foreign-key consistency and expected row counts. This is a
regression test with fictional rows, not a Cloudflare D1 restore or certification
of any production archive. Production restore certification remains false.

