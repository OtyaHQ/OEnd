# Otya ecosystem production D1 backups

The central GitHub Actions workflow is configured to back up all five active production D1 databases:

| Production database | Product/service | Private R2 destination | Bucket location |
|---|---|---|---|
| `otya-end-db` | OEnd | `otya-core-backups` | ENAM |
| `otya-id-db` | OID | `otya-auth-backups` | WEUR |
| `o-prod-db` | O | `otya-core-backups` | ENAM |
| `opoint-prod-db` | Opoint | `otyapoint-backups` | WEUR |
| `omy-play-prod-db` | Omy Play | `otya-core-backups` | ENAM |

All three R2 buckets have their managed `r2.dev` public endpoint disabled and no custom public hostname. The old legacy database snapshots remain in place; this workflow writes new database-specific object prefixes and does not overwrite or delete them.

## Workflow behavior

`.github/workflows/backup-core-auth-d1.yml` is scheduled daily at 04:15 UTC, runs when its backup source files change, and can also be manually dispatched from `main`.

OEnd, OID and O are exported using pinned Wrangler remote D1 exports from their canonical production configurations. Opoint uses its repository-owned export script and safeguards. Omy Play is exported using its production Wrangler configuration. Every snapshot has a 512 MiB safety limit, a SHA-256 digest and a unique dated R2 object key. The workflow uploads each SQL snapshot to its private R2 bucket, downloads it again, and verifies both the byte count and SHA-256 before reporting success. Temporary SQL files are removed from the GitHub runner.

The workflow does not change database schemas, migrate application data, deploy Workers, or delete previous backups. Retention is deliberately unlimited until a separate retention and recovery policy is approved.

## Required GitHub Actions credentials

Configure repository secrets in **OtyaEnd → Settings → Secrets and variables → Actions**:

- `CLOUDFLARE_ACCOUNT_ID`
- `OTYA_D1_BACKUP_API_TOKEN` (a dedicated Cloudflare API token, not the Worker deployment token)

The dedicated token needs **D1 Edit** for the five production databases because Cloudflare D1 export locks the database during export, plus **Workers R2 Storage Write** for the three destination buckets so the workflow can upload snapshots and read them back. Scope it to the Otya Cloudflare account and the specific D1 databases and buckets where Cloudflare supports resource-level scope. Do not reuse the Worker deployment token or an account-global token. Never put credentials in Git, Worker variables, logs, or chat.

## Recovery acceptance

The export job runs only on the daily schedule or a deliberate manual dispatch. A push to the backup source runs safeguards only, so ordinary commits do not repeatedly invoke remote database exports.

A successful upload/read-back proves that a snapshot was stored intact; it does not yet certify that the application can be restored. A separate restore drill must import snapshots into disposable D1 databases, validate migration ledgers and key application invariants, and document recovery time and rollback steps before backups are called restore-certified.
