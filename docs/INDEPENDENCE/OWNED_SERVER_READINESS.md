# Otya-owned Linux server readiness and delivery order

Current primary runtime stays Cloudflare: OID identity, OEnd gateway, Atlas/Opoint ledger and O operations. AWS remains narrowly scoped to accepted mobile-money execution and independent recovery (see OEnd #556). This supersedes the historical AWS-not-authorized direction in draft #431 only for the approved hybrid design, not live provider activation. Cloudflare and AWS are not permanent runtime requirements.

## First finish the system, without a cloud migration
1. Review overlapping draft changes against current main; finish real CI and integrate compatible source-only improvements without cloud deploy markers. Current backup/recovery drafts OEnd #554/#555, Atlas #248 and hybrid OEnd #556/Atlas #249/.github #10 are not merged or deployed by this change.
2. Prove core company, staff/branch permissions, stock, sales, cash and ledger journey on the actual service. Atlas portable SQLite rehearsal uses existing business code without a cloud dependency; production still uses D1. Finish missing product flows and current auth/account, UI, privacy, and reconciliation acceptance tests before expanding infrastructure.
3. Activate nothing financial until MTN/Airtel Uganda merchant contracts, actual adapters, authenticated status/callback processing, OEnd client/forwarding, durable idempotency and settlement tests are accepted. Continue supporting unrelated Cloudflare services. Keep required provider execution gates.
4. Independently copy verified database archives, object storage, source and release artifacts. Record restore drills, data/secret custody, RPO/RTO and exact version receipts. Source alone is not a data backup or a runnable release.

## Prepare for an owned machine
- OEnd: private HTTP service clients with authenticated OID/Atlas/O routes; build a provider-neutral Node HTTP host and TLS reverse proxy. Keep gateway as public ingress, deny product ports publicly.
- OID: migrate identity stores and key material through controlled restore; exercise passwords/MFA/session revocation and verification transport. Preserve subject identifiers. Never use synthetic login outside tests.
- Atlas: current D1 SQLite dialect is a pragmatic first portable profile. Test every business write/transaction and concurrent load before approving a persistent single-writer SQLite deployment. PostgreSQL is an independent future migration, not just a URL change.
- O/OBackup: isolate KV/object storage, jobs/queues/workflows and schedules behind capability contracts; preserve audit, bounded retries, idempotency and lock ordering. Use durable state, not in-process timers alone.
- Mobile-money connector: provider allowlisting and outbound network acceptance determine where it can operate. Keep separate execution store, secrets and one writer; a physical server must meet provider and availability requirements before moving that role.
- Workstation/physical server: approved OS, reproducible artifacts, non-root processes or containers, private data volumes, disk encryption, OS updates, IAM/service auth, independent monitoring and off-site encrypted backups. Add UPS, internet failover and separate administration path. Hardware ownership does not establish high availability.

## Recover source without GitHub
Use scripts/portable_source_release.py on an operator-controlled workstation with the three local complete Git clones, approved full commit IDs and a private 0700 directory. The CLI creates source-only tar files plus a SHA-256 manifest, verifies paths/blob contents/modes against the selected Git trees at creation and checks archive commit ID. It rejects missing files, submodules, LFS pointer-only sources and unsafe symlinks rather than silently making an incomplete kit.
```sh
python3 scripts/portable_source_release.py create --output-parent /path/to/private-recovery \
  --clones-json '{"OEnd":"/path/to/OEnd","Atlas-Otya":"/path/to/Atlas-Otya",".github":"/path/to/.github"}' \
  --commits-json '{"OEnd":"REVIEWED_FULL_SHA","Atlas-Otya":"REVIEWED_FULL_SHA",".github":"REVIEWED_FULL_SHA"}'
python3 scripts/portable_source_release.py verify /path/to/generated-kit \
  --commits-json '{"OEnd":"REVIEWED_FULL_SHA","Atlas-Otya":"REVIEWED_FULL_SHA",".github":"REVIEWED_FULL_SHA"}'
```
Replace placeholders with valid exact 40-character SHA IDs; use compatible reviewed revisions. No untracked local files are copied; committed secrets, if any, would still be included, so review the selected source before packaging. The script neither encrypts nor uploads. Encrypt the entire kit separately before off-host storage, protect manifest digest and commit IDs independently, and use a separate signed release receipt if available. Offline verify checks archive bytes against that manifest and commit metadata; it is not cryptographic source attestation if the manifest is replaced. No extraction is performed. Review archive links/contents before extraction. Save built artifacts, dependency cache/OCI images, schema snapshots and separately custodied secret/recovery materials as separate approved artifacts. Test rebuild on an isolated Linux host without network or source-provider dependency before claiming offline recovery.

## Exit criteria
One reviewed production profile (Cloudflare + AWS connector/recovery) remains primary until all equivalent Linux paths and independent restore are tested; no forced infrastructure migration. A self-hosted profile is complete only when real identity, authorization, business writes, UI, queues/storage, provider gates and disaster recovery all pass. This source kit and Atlas test are preparation, not deployable ecosystem software.
