# Cross-cloud recovery and dependency independence

**Status:** implementation candidate; no cloud resources provisioned or production data copied. Otya owns its business rules and records; infrastructure providers remain replaceable where practical. This supplements the Independence Programme and the current two-product architecture. It is not an authorization to migrate databases, duplicate payment execution or expand provider data processing.

## Design: one writer, independent recovery

Cloudflare remains the normal runtime for OEnd, OID, Atlas and O. OBackup produces portable SQL exports; a recovery operator can transfer already verified export files into a separate, organization-owned AWS recovery account. AWS is not on the normal customer request path. A Cloudflare outage must not prevent an authorized operator from retrieving the previously archived copy. An AWS outage must not interrupt the primary application. A SQL archive is not an active database replica, and this is not automatic failover.

Do not run two writable financial ledgers, two authoritative identity stores or automatic payment rerouting. During loss of authoritative state or a provider timeout, remain safe: offline drafts are provisional, unknown financial outcomes remain unknown, and external actions require reconciliation.

## Dependency/failure-domain register

| Capability | Primary dependency | Independence path | Current acceptance gate |
| --- | --- | --- | --- |
| DNS and public entry | Domain registrar, Cloudflare DNS/edge | Independent, secured registrar recovery; export zone and certificate configuration; separately hosted incident/status page on an independently managed domain; controlled DNS cutover | Verify ownership and registrar recovery; run a test-domain DNS switch; never fail over an untested auth origin |
| OEnd gateway and web | Workers, service bindings | Container/Linux recovery runtime behind an approved TLS endpoint; port only critical routes behind Otya API contracts | Implement runtime adapters, authenticated integration and rollback tests |
| OID | Workers, D1, local cryptographic material | Encrypted independent export, private recovery material custody, isolated identity read/validation rehearsal | Preserve identifiers, session/revocation semantics, MFA and token keys; no permissive emergency login |
| Atlas | Workers, D1, R2 | Export SQL plus receipts/objects; SQLite rehearsal, then database adapter conformance; carefully scoped offline draft entry | Financial invariants, branch checks, reconciliation, single-writer fence, restore and authorized cutover |
| Recovery | OBackup, Cloudflare/R2 | Verified versioned, retention-protected encrypted AWS S3 copies plus separate receipt custody; optional encrypted offline copy | Credential approval, real sandbox round trip, restore evidence and reviewed retention |
| Source and deploy | GitHub, Actions | Encrypted offline Git bundles of reviewed repositories, dependency lockfiles, trusted build artifacts and configuration exports; clean-machine build instructions | Prove from offline copy; protect signing/recovery material separately; no production secrets in code bundles |
| Email/SMS | Resend and approved SMS adapter | Provider-neutral delivery contract, queued transactional messages with bounded retry; independently approved alternate sender | Consent, duplicate suppression, delivery states, replay and OTP security; no automatic OTP bypass |
| Push/mobile integrity | Firebase/mobile platform | In-app status/refresh for ordinary notifications, independent monitoring; preserve security checks | Offline/device tests; no security bypass if attestation is required |
| Owner intelligence | AI/model provider | Model-independent work/approval contract; approved alternative model or non-AI/manual workflow | Domain and permission conformance, privacy and cost review; no privileged auto-execution |
| Payment/provider rails | Approved Uganda providers, network | Narrow provider connector (e.g. AWS when stable egress is required), independent operational reconciliation and manual incident controls | Per-provider sandbox, idempotency, inquiry, settlement and compliance; never duplicate live transfers |
| Observability | Cloudflare/GitHub | Independent uptime probes, secure export of minimal incident evidence; separate incident communications | Independent failure drill; redact sensitive data |

An independent recovery account must use separate, securely recoverable root/admin identities, MFA, billing alerts, scoped roles, access logs and key custody. Avoid making access to the backup account or recovery tool depend exclusively on Cloudflare SSO, GitHub Actions, an Otya account or the primary corporate mailbox. A separate AWS account is recommended; choose account/region only after ownership, data-transfer, cost and retention reviews. Do not publish any actual infrastructure identifiers, credentials, records or recovery receipts.

## Offline-capable archive operator tool

`scripts/offsite_recovery.py` uses Python 3.11+ standard library and a recent AWS CLI v2; no Wrangler, GitHub token or Cloudflare API needed. Copy the reviewed script and this public-safe procedure into the approved encrypted recovery kit **before** an outage. No scheduled cloud action is included.

- Input: one already verified SQL export from an allowlisted OBackup database, original SHA-256 and byte count recorded independently at export. Maximum 512 MiB per file.
- Destination: explicitly chosen AWS account, general-purpose S3 bucket, region and customer-managed KMS key in the recovery account.
- Preflight: STS account match, bucket owner checks, versioning, all four bucket-level public-access blocks and approved default Object Lock retention. The tool never enables/configures these controls.
- Publication: privately stage and rehash; upload with conditional no-overwrite and explicit SHA-256/SSE-KMS; read exact version metadata and bytes back, verify retention/key/checksum/length; emit a private receipt only on success.
- Recovery: trust a separately protected receipt and an independently supplied approved account/bucket/key/region; fetch that precise version; verify before making a new local SQL file. Never execute or import SQL, delete an S3 object or update a live system.
- Any ambiguous failure leaves an existing remote object alone. Inspect the private AWS history before retrying; a second publish with the same key will be rejected, not overwritten. No backup receipt implies no certified publication.
- The receipt is not signed; store it in the independently protected recovery register with the original export metadata. Do not trust a receipt obtained from an unverified source.

### Approved setup (owner action needed)

Use a private encrypted workstation or independent recovery host. Configure short-lived AWS role credentials out of band; never put keys in scripts, source or chat. Prepare a dedicated recovery bucket with versioning and all public access blocked, default Object Lock retention chosen after legal/data lifecycle review, and a customer-managed KMS key with recoverable authorized access. Governance retention can be bypassed by appropriately privileged principals; deny bypass/delete to operational roles. Do not select compliance retention until its implications are reviewed. Maintain separate admin, backup-publisher and restore-reader duties; use explicit policy restrictions on this prefix and KMS key. Allow only required STS, bucket-read/control verification, object write/read-version/checksum/retention and KMS data-key/decrypt operations as appropriate; no delete, retention bypass, public policy or bucket/key administration to the transfer tool role. A separate reader needs version-read/decrypt, not write. The publisher needs read-back access to validate publication. Protect KMS from deletion; encrypted objects without their keys cannot be recovered.

AWS CLI reference: [PutObject](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-object.html), [GetObject](https://docs.aws.amazon.com/cli/latest/reference/s3api/get-object.html), [Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html).

### Rehearse with synthetic data first

Set the shell variables in a private operator environment to approved values. The following commands refer to an already verified local SQL export and the digest/byte count from trusted export evidence; the script does not fetch production data.

```sh
python3 scripts/offsite_recovery.py publish \
  --source "$VERIFIED_SQL" --database "$DATABASE_NAME" \
  --sha256 "$VERIFIED_SHA256" --bytes "$VERIFIED_BYTES" \
  --bucket "$RECOVERY_BUCKET" --account "$RECOVERY_ACCOUNT" \
  --region "$RECOVERY_REGION" --kms-key "$RECOVERY_KMS_ARN" \
  --receipt "$PRIVATE_RECEIPT"

python3 scripts/offsite_recovery.py recover \
  --receipt "$PRIVATE_RECEIPT" --output "$NEW_LOCAL_SQL" \
  --bucket "$RECOVERY_BUCKET" --account "$RECOVERY_ACCOUNT" \
  --region "$RECOVERY_REGION" --kms-key "$RECOVERY_KMS_ARN"
```

Run from an independently authorized recovery host, not a public workflow. Test with a synthetic SQL export and a dedicated non-production bucket before authorizing any restricted real records. The test workflow runs mocks only and does not accept AWS or Cloudflare credentials. Do not publish real SQL, checksums tied to restricted records, receipt locations or runtime inventory in workflow artifacts or logs.

An S3 byte-perfect retrieval is not proof of database restore. For production readiness, separately import into a disposable local SQLite or isolated verified D1 target, compare schema/row counts/financial totals, test identity and operational behavior, and record measured data loss and recovery time. Do not import unknown SQL or overwrite production. Use the Atlas restore verifier where applicable. For larger archives, review limits and an isolated import procedure rather than bypass limits.

## Sequencing and proposed targets (not current promises)

1. Approve independent account ownership, region/data classification and retention; finish existing OBackup archive preflight without weakening credential restrictions. Prove one synthetic archive round trip.
2. Verify portable SQL from all eight configured targets and separately archive receipts/objects, required source/build artifacts, configuration, and recovery key material. Retain manifests privately; monitor freshness independently. Start with a proposed daily portable archive target (24-hour maximum age) and an isolated recovery target of four hours; tighten for live operations only after measuring and approving.
3. Rehearse Cloudflare unavailable: independent AWS download, local SQLite restore, OID/Atlas data and financial reconciliation. Rehearse GitHub unavailable: restore source and build from an approved independent bundle. Also rehearse AWS unavailable while primary operations stay healthy.
4. Implement and verify provider-neutral runtime/storage/session/queue adapters for selected critical operations, using the existing portability proposal as input. Run a synthetic alternative-host deployment, then deliberate write-fenced failover and failback drills. Do not signal production continuity until complete.
5. Introduce provider alternatives capability by capability, with pause/retry rules and measured continuity. Avoid a permanently duplicated production fleet without proven justification.

Review recovery ownership, recovery-point/time objectives and alternate-runtime costs before any production provisioning. Document actual results privately after every exercise. Offsite copies protect previously archived data, not changes after the last successful export.
