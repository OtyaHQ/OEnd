# Otya ecosystem production D1 recovery and backups

## Recovery layers and current status

Otya uses two recovery layers because D1 Time Travel and an exported SQL archive solve different problems.

1. **Native D1 Time Travel** is Cloudflare-managed point-in-time recovery. It is always enabled for databases on the production storage subsystem. Cloudflare Free supports restores up to 7 days; Workers Paid supports up to 30 days. It is the first-line rollback mechanism for accidental writes and failed migrations.
2. **R2 bookmark manifests** are small, private metadata records containing a verified D1 bookmark and an expiry estimate. They locate a restore point and retain evidence outside the database. They are not copies of the SQL data and do not extend Cloudflare's Time Travel retention.
3. **Full SQL exports into private R2** provide portable, longer-term data archives. The D1 export REST API requires account-scoped D1 Write permission because it locks the database while the export runs. This permission cannot be restricted to individual database IDs through Cloudflare API-token resource policies.

All five canonical and both legacy production databases report `version: production`; they use Time Travel, not the legacy alpha-only `D1Database.dump()` API or snapshot backup commands. A read-only Cloudflare bookmark request was successfully verified for all seven databases on 23 November 2026. The current account is on Workers Free, so the native restore window is 7 days.

| Production database | Product/service | D1 binding in private backup Worker | Private R2 destination | Daily UTC start |
|---|---|---|---|---|
| otya-end-db | OEnd | OEND_DB | otya-core-backups | 04:15 |
| otya-id-db | OID | OID_DB | otya-auth-backups | 04:25 |
| o-prod-db | O | O_DB | otya-core-backups | 04:35 |
| opoint-prod-db | Opoint | OPOINT_DB | otyapoint-backups | 04:45 |
| omy-play-prod-db | Omy Play | OMY_PLAY_DB | otya-core-backups | 04:55 |
| otya-store-db | Legacy Otya Core | LEGACY_CORE_DB | otya-core-backups | 05:05 |
| otya-auth-db | Legacy Otya Auth | LEGACY_AUTH_DB | otya-auth-backups | 05:15 |

The three private R2 buckets exist in the account: `otya-core-backups`, `otya-auth-backups`, and `otyapoint-backups`. They are the intended destination for bookmark manifests and any future full SQL exports. The backup Worker has no public route and uses native D1/R2 bindings.

## Bookmark-only mode (no D1 API token required)

When `D1_BACKUP_API_TOKEN` is not bound, the private Workflow:

1. Resolves exactly one database target.
2. Starts a D1 Sessions API session with `first-primary`.
3. Executes a read-only `SELECT 1` to obtain the current database bookmark through `session.getBookmark()`.
4. Writes a JSON manifest with the bookmark, capture time, recovery window, expiry estimate, database identity, and restore command to the appropriate private R2 bucket.
5. Verifies the uploaded manifest's stored size and ETag with R2 `head()`, then reads the object back and compares its exact text and SHA-256 digest. The digest certifies the bookmark-manifest file only; it is not a digest or backup of the D1 database contents.

This mode does not change database rows, create a SQL export, or bypass D1 permissions. The bookmark identifies a Cloudflare-managed Time Travel state; the data remains under Cloudflare's D1 retention policy. The manifest is explicitly marked `restoreCertified: false` until an isolated restore rehearsal passes.

On the current Free plan, the manifest records a 7-day recovery window. When the account moves to Workers Paid, update `TIME_TRAVEL_RETENTION_DAYS` to `30` only after the account plan is actually upgraded and the live D1 limit is rechecked.

## Full SQL export mode (longer-term archive)

When a dedicated `D1_BACKUP_API_TOKEN` Secrets Store binding is added, the same Workflow switches to the existing full SQL export path:

- starts a D1-compatible export;
- polls by the export bookmark;
- obtains a fresh signed download URL only after completion;
- requires numeric Content-Length and enforces the 512 MiB database limit;
- streams without buffering the full SQL dump in memory, using `FixedLengthStream`;
- uploads to private R2 and verifies stored size and ETag;
- writes a manifest with `restoreCertified: false`.

Cloudflare's D1 export endpoint requires D1 Write, not D1 Read, because export locks the database while it completes. The permission group is account-wide and Cloudflare does not support scoping it to individual D1 database IDs. The connected API-token management path reports both D1 Read and D1 Write as non-selectable, so this programme does not create or reuse a broad token. No `D1_BACKUP_API_TOKEN` has been created or stored.

Do not add a token to GitHub Actions, Wrangler vars, a public Worker, or this repository. If Cloudflare exposes an approved token-provisioning path to the account owner, create a dedicated D1 Write token with a defined expiry, place it directly in the existing Workers-scoped Secrets Store, and bind it only to this private backup Worker. Keep it separate from the Worker deployment identity.

## Workflow schedule and cutover

The private Worker uses a Cloudflare Workflow. Workflow-binding schedules support up to 100 cron expressions per account and do not consume the separate Worker Cron Trigger slots. The seven staggered UTC times above remain the intended daily cadence.

The private Worker was deployed with seven D1 bindings and three R2 bindings and all seven targets passed manual bookmark capture on 23 November 2026. Each Workflow instance completed one bookmark step and each R2 manifest was fetched independently; the SHA-256 computed from the fetched object exactly matched the digest returned by the Worker.

The reviewed source configuration now defines the seven staggered Workflow schedules as the intended daily cadence: 04:15, 04:25, 04:35, 04:45, 04:55, 05:05 and 05:15 UTC. Once this configuration passes CI and is merged, the live Workflow will be updated to match. Concurrency is capped at one, so database operations run sequentially and do not overlap. These are Workflow schedules, not Worker Cron Triggers, and therefore do not consume the separate Free-plan five-trigger limit.

Continue monitoring the next scheduled cycle and verify all seven instances complete and write new R2 manifests. The manual captures do not certify restore; all manifests remain `restoreCertified: false` until an isolated restore rehearsal passes.

Keep the GitHub Actions SQL-export fallback unchanged until the full SQL export path is separately operational. The GitHub workflow may continue to fail its explicit credential preflight when its missing export token is absent; that must not be reported as a successful SQL backup. The bookmark-only path is a distinct recovery layer.

## Restore and retirement safety

To restore a database while its Time Travel bookmark remains within retention, review the manifest and use the documented `wrangler d1 time-travel restore <database> --bookmark=<bookmark>` procedure. A restore is destructive and overwrites the live database in place. Never run it against production as a test. Rehearse first with a disposable target database, validate the migration ledger and critical application invariants, and record recovery time.

Keep all seven databases in coverage while legacy Workers still exist. Do not delete legacy databases, queues, R2 objects, secrets, or Workers until inbound routes, service bindings, scheduled tasks, consumers, and webhook-ledger drift are reconciled and a successful restore rehearsal is recorded.
