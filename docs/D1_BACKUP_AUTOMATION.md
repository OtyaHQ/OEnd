# Otya ecosystem production D1 backups

## Current state and coverage

The GitHub Actions backup in \`.github/workflows/backup-core-auth-d1.yml\` remains active as a fallback while the new backend Workflow is being introduced. Do not disable that fallback until the backend Worker has been deployed and a complete manual Workflow execution has been verified.

The Cloudflare account currently contains seven production D1 databases. The backup inventory includes the five canonical databases and both legacy databases because legacy Workers and their data have not yet been formally retired or reconciled.

| Production database | Product/service | Private R2 destination | Inventory |
|---|---|---|---|
| \`otya-end-db\` | OEnd | \`otya-core-backups\` | Canonical |
| \`otya-id-db\` | OID | \`otya-auth-backups\` | Canonical |
| \`o-prod-db\` | O | \`otya-core-backups\` | Canonical |
| \`opoint-prod-db\` | Opoint | \`otyapoint-backups\` | Canonical |
| \`omy-play-prod-db\` | Omy Play | \`otya-core-backups\` | Canonical |
| \`otya-store-db\` | Legacy Otya Core | \`otya-core-backups\` | Protect until retirement |
| \`otya-auth-db\` | Legacy Otya Auth | \`otya-auth-backups\` | Protect until retirement |

The three backup R2 buckets are private. Their public \`r2.dev\` endpoints are disabled, and they have no public custom hostnames. No existing snapshots are overwritten or deleted by the new object-key scheme.

## Backend-owned architecture

The dedicated Worker configuration is \`wrangler.d1-backup.toml\`. It deploys a private Cloudflare Workflow named \`otya-d1-backup\`. The Worker has no public route, has \`workers_dev = false\`, and uses a Workflow binding rather than consuming one of the account's limited Cron Trigger slots.

The D1 export API token is read at runtime from the existing Cloudflare account Secrets Store through the \`D1_BACKUP_API_TOKEN\` binding. The token value must never be committed to source, placed in Wrangler \`vars\`, stored in GitHub Actions, written to logs, or pasted into chat. The account ID is non-secret configuration metadata.

Create a dedicated Cloudflare API token with D1 Edit access scoped to the seven listed production D1 databases only. R2 permissions are not required on this API token: the Worker receives access to the three private R2 buckets through native bucket bindings. Add the token value to the existing \`default_secrets_store\` as a secret named \`D1_BACKUP_API_TOKEN\`, with Workers scope. Do not reuse a broad account token or a deployment credential.

The Workflow exports databases sequentially so it does not deliberately lock several production databases at once. For each database it:

1. Starts an export with the D1 export API using D1-compatible dump format.
2. Polls the export by its returned Time Travel bookmark until complete.
3. Obtains a fresh signed download URL and streams the SQL file directly into the correct private R2 bucket.
4. Enforces the existing 512 MiB per-database maximum while streaming.
5. Checks the returned R2 object size and performs a read-after-write \`head()\` check for matching size and ETag.
6. Writes a JSON manifest with the database, export bookmark, object key, byte count, ETag and verification type.

A separate database failure is recorded without skipping attempts for the remaining databases. The overall Workflow is marked failed if any target failed, so partial backup runs are not reported as complete.

The R2 HEAD size and ETag verification confirms that the object metadata matches the upload result. It is not a SHA-256 content digest and does not certify that the database can be restored. The manifest therefore explicitly records \`restoreCertified: false\`. A separate isolated restore drill remains mandatory before backups can be called restore-certified.

## Safe cutover sequence

1. In the Cloudflare dashboard, create the dedicated D1 Edit API token scoped to the seven production databases.
2. Add it directly to the existing account Secrets Store as \`D1_BACKUP_API_TOKEN\` with Workers scope. Do not send the token through ChatGPT or GitHub.
3. After this branch has passed review and been merged, deploy the private backup Worker with \`npx wrangler deploy --config wrangler.d1-backup.toml\`. The configuration intentionally has no automatic schedule yet.
4. Trigger one manual \`otya-d1-backup\` Workflow instance through the Cloudflare Workflows API or dashboard. Confirm that all seven SQL objects and their manifests exist in their intended private R2 buckets, and inspect the per-database byte counts and ETags.
5. Only after the manual run succeeds, enable the Workflow schedule at \`15 4 * * *\` and remove the GitHub Actions export job and daily schedule in the same controlled cutover. Keep GitHub's source validation and tests; keep backup execution and its credentials inside Cloudflare.
6. Perform a separate restore rehearsal into disposable D1 databases. Validate migration ledgers and critical application invariants, then document recovery time and rollback steps.

The old GitHub Actions backup must remain as a temporary fallback until steps 1–4 have passed. This prevents a gap in backup coverage. Once the backend schedule is proven, the GitHub workflow should retain only code-level validation and must no longer require a Cloudflare API credential.

Legacy D1 databases and their backup objects must not be deleted as part of this change. Retire them only after the related Workers are off traffic, data authority and webhook/event drift have been reconciled, and a successful restore rehearsal has been recorded.
