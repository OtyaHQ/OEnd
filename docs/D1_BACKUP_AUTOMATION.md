# Otya ecosystem production D1 backups

## Current state and coverage

The GitHub Actions backup workflow at .github/workflows/backup-core-auth-d1.yml remains active as a fallback while the new backend Workflow is introduced. Do not disable that fallback until the backend Worker has been deployed and a complete manual execution has been verified for all seven targets.

The Cloudflare account contains seven production D1 databases. The backup inventory includes the five canonical databases and both legacy databases because legacy Workers and their data have not yet been formally retired or reconciled.

| Production database | Product/service | Private R2 destination | Daily UTC start |
|---|---|---|---|
| otya-end-db | OEnd | otya-core-backups | 04:15 |
| otya-id-db | OID | otya-auth-backups | 04:25 |
| o-prod-db | O | otya-core-backups | 04:35 |
| opoint-prod-db | Opoint | otyapoint-backups | 04:45 |
| omy-play-prod-db | Omy Play | otya-core-backups | 04:55 |
| otya-store-db | Legacy Otya Core | otya-core-backups | 05:05 |
| otya-auth-db | Legacy Otya Auth | otya-auth-backups | 05:15 |

The starts are intentionally staggered at ten-minute intervals. Each scheduled Workflow instance backs up exactly one D1 database. This avoids the 50-subrequest Free-plan ceiling that a single multi-database instance could exceed. Each instance permits at most 40 status polls; including start, final signed-URL lookup and SQL download, the expected ceiling is 43 external requests for that backup. Polling steps are configured without automatic retries so a failed request cannot silently exceed the planned subrequest budget; the next scheduled run or a controlled manual retry can recover it.

The three backup R2 buckets are private. Their public r2.dev endpoints are disabled, and they have no public custom hostnames. The new unique object-key scheme does not overwrite or delete existing snapshots.

## Backend-owned architecture

The dedicated Worker configuration is wrangler.d1-backup.toml. It deploys a private Cloudflare Workflow named otya-d1-backup. The Worker has no public route, has workers_dev = false, and will use Workflow schedules rather than account Cron Triggers. Automatic schedules are intentionally absent from the initial deployment so all seven database targets can be verified manually before scheduled cutover.

The D1 export API token is read at runtime from the existing Cloudflare account Secrets Store through the D1_BACKUP_API_TOKEN binding. The token value must never be committed to source, placed in Wrangler vars, stored in GitHub Actions, written to logs, or pasted into chat. The account ID is non-secret configuration metadata.

Create a dedicated Cloudflare API token with D1 Write on the Otya Cloudflare account. Important scope limitation: Cloudflare API-token policies support User, Account and Zone resources, but not individual D1 database resources. D1 Write is therefore account-wide and can affect every D1 database in this account; it cannot truthfully be restricted to these seven database IDs. Treat this as a privileged credential and do not create it unless the account owner explicitly accepts that scope. Keep it separate from the Worker deployment token. R2 permissions are not required on this API token because the Worker receives access to the three private R2 buckets through native bucket bindings. Add the D1 token directly to the existing default_secrets_store as D1_BACKUP_API_TOKEN with Workers scope, and bind it only to the private otya-d1-backup Worker. Do not add it to GitHub, Wrangler vars, or any other Worker.

For each database, the Workflow starts a D1-compatible export, polls by its Time Travel bookmark, obtains a fresh signed SQL download URL, requires a valid Content-Length, and streams the SQL into the correct private R2 bucket through FixedLengthStream. This is required because R2 rejects generic TransformStream bodies with unknown length. The stream is checked against its declared byte count and the 512 MiB per-database maximum without buffering the full SQL dump in memory. The Worker then checks stored byte count and R2 ETag with a read-after-write head() call and writes a JSON manifest with the database, bookmark, object key, byte count and verification type.

The R2 HEAD size and ETag verification confirms that the object metadata matches the upload result. It is not a SHA-256 content digest and does not certify that the database can be restored. The manifest therefore explicitly records restoreCertified: false. A separate isolated restore drill remains mandatory before backups can be called restore-certified.

## Safe cutover sequence

1. Obtain explicit acceptance for the account-wide D1 Write scope. Cloudflare API tokens do not support per-D1-database resource scoping.
2. Add the dedicated token directly to the existing account Secrets Store as D1_BACKUP_API_TOKEN with Workers scope. Bind it only to the private backup Worker. Do not send the token through ChatGPT or GitHub.
3. After PR #351 passes review and is merged, deploy the private backup Worker with npx wrangler deploy --config wrangler.d1-backup.toml. The first deployment intentionally creates no recurring schedule.
4. Trigger seven manual Workflow instances, one for each database, passing a databaseName payload. Confirm seven SQL objects and seven manifests exist in their intended private R2 buckets, then inspect per-database sizes and ETags.
5. Only after all seven manual runs pass, add the seven staggered cron schedules below to the Wrangler configuration and deploy that config. Keep the GitHub Actions fallback until the scheduled backend runs are verified; then remove its export job and schedule while retaining source validation and tests in GitHub.
6. Perform a separate restore rehearsal into disposable D1 databases. Validate migration ledgers and critical application invariants, then document recovery time and rollback steps.

The recurring schedules to add after manual acceptance are:
- 04:15 UTC — OEnd
- 04:25 UTC — OID
- 04:35 UTC — O
- 04:45 UTC — Opoint
- 04:55 UTC — Omy Play
- 05:05 UTC — Legacy Otya Core
- 05:15 UTC — Legacy Otya Auth

The old GitHub Actions backup must remain a fallback until all seven manual backend runs succeed. Legacy D1 databases and their backup objects must not be deleted until their Workers are retired, data authority and webhook/event drift are reconciled, and a successful restore rehearsal is recorded.
