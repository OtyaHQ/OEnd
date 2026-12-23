# Integrated Otya recovery candidate

The consolidation candidate combines OEnd #554–558, Atlas-Otya #248–251 (251 follows 250), and .github #9–11. Original drafts are preserved for audit and review. Only these reviewed changes are included; older product drafts are NOT silently overwritten or deemed merged. Use matching reviewed candidate checkouts.

## Independent local identity and backend

Node 24 is sufficient for the tested OID and Atlas HTTP recovery slice. No external npm runtime package, cloud account or internet connection is needed for these tests; a Node runtime must already be installed.

```sh
bash scripts/rehearse-portable-ecosystem.sh /absolute/path/to/reviewed/Atlas-Otya
```

The runner creates temporary synthetic databases with repository schema and real code. The OID test uses the same JWT crypto helpers as the production implementation, a private test key and read-only identity DB; refuses normal account IDs; cannot issue credentials, perform login, MFA, password reset or refresh. Atlas resolves authorization through actual private HTTP verification, not a mock in the cross-repository test. Deleted synthetic accounts are denied, and an identity outage returns 503. Both hosts bind only IPv4 loopback. Do not expose either host or copy live data or keys into the rehearsal.

The identity-only test runs in CI. The integrated test must run with a reviewed Atlas checkout explicitly and fails on a missing/bad checkout when invoked through the shell runner. No automation attempts private cross-repository downloads or requires additional GitHub credentials.

## Integration order and exclusions

| Area | Included drafts | Outstanding release decisions |
| --- | --- | --- |
| OEnd | #554, #555, #556, #557, #558 | #545, #546, #550, #516 have overlapping or older-base changes; reconcile gateway, footer, deployment workflows and account/receipt changes on the candidate with full tests. |
| Atlas | #248, #249, #250, #251 | #243, #244, #246, #247 overlap workflow, migration, Flutter client, README and receipt code. In particular #247 proposes deleting installed-client source; confirm replacement browser and installed-user retirement before deletion. Do not enable live provider execution. |
| Organization | #9, #10, #11 | Confirm review gates and ownership. |

Do not merge the original draft branches and the consolidation branch indiscriminately: they contain overlapping changes. Review the consolidated diffs and close superseded drafts only after accepted integration. No original branches or application code were deleted by this consolidation.

## Still required for a fully independent production ecosystem

- Full OID identity, MFA, session refresh/revocation and secure key migration, with runtime-neutral database and rate-limit adapters. The read-only synthetic verifier is not production authentication.
- Portable gateway, customer UI, Atlas browser sessions, O operations, private object storage and durable job service. Test against real contract implementations rather than replacing financial state with mocks.
- Build and cache container images and package artifacts; run offline rebuild on a separate Linux host. No container build is claimed here.
- Confirm MTN/Airtel provider contracts, real connectivity, settlement and unique transaction/idempotency semantics. Activate only after separate authorization.
- Prove data backup and restore with encrypted copies in separate failure domains and signed release evidence; define RPO/RTO, single-writer fencing, failback and secret custody.
- Run complete CI (including Flutter and all migration/financial invariants) against the candidate; no unattended deploy or production migration.

## Local independent SQL archive

On an operator-owned encrypted removable drive or separately administered server volume, create a private directory (0700). Use the canonical database name, expected byte count and SHA-256 from a separately trusted backup manifest. The following uses placeholders; substitute reviewed values and existing directories.

```sh
python3 scripts/local_recovery_archive.py publish --vault /mnt/private/archive \
  --database otya-id-db --source /private/snapshot.sql --sha256 REVIEWED_SHA256 \
  --bytes REVIEWED_BYTE_COUNT --acknowledge-encrypted-volume
python3 scripts/local_recovery_archive.py recover --vault /mnt/private/archive \
  --database otya-id-db --output /private/restore.sql --sha256 REVIEWED_SHA256 \
  --bytes REVIEWED_BYTE_COUNT --acknowledge-encrypted-volume
```

This checks size and SHA-256, stages privately, refuses symlinks and overwrites, and publishes verified bytes without network or database imports. This is not encryption software, tamper-proof storage, or proof of physical separation. Encrypt and isolate the disk separately, retain the digest independently, and rehearse database imports separately. Keep more than one geographically separated copy.

## Optional container-based contract rehearsal

The provided Dockerfile is a **test runner**, not an application deployment. Build once on an approved environment with the base image available; record and pin its reviewed content digest and export/cache the image for disconnected use. The base tag in this source is not an immutable digest. A Docker engine was unavailable for local validation; the equivalent shell runner was tested on Node 24.

```sh
docker build -t otya-portable-rehearsal -f deploy/portable/Dockerfile deploy/portable
docker run --rm --network none --read-only --tmpfs /tmp:rw,nosuid,nodev,mode=1777 \
  --mount type=bind,source=/absolute/path/OEnd,target=/workspace/OEnd,readonly \
  --mount type=bind,source=/absolute/path/Atlas-Otya,target=/workspace/Atlas-Otya,readonly \
  otya-portable-rehearsal
```

Use reviewed source directories readable by the image's non-root user. Do not mount production data, keys, Docker socket or credentials; do not publish any ports. Network-none permits loopback within the container. The test runner generates its own temporary synthetic data and deletes it.

## Portable mobile-money status transport

The private OEnd status client uses standard Web Crypto and fetch with explicit approved origin, independent internal secret/HMAC key, per-request nonce, no redirects and bounded responses. The test checks interoperability with the connector's actual signing verifier over local HTTP. Only MTN/Airtel collection or disbursement observations are accepted; wrong provider/reference, malformed response, timeout or missing operation remain unknown. This does not prove settlement, write a ledger entry or authorize retries. No public route or production gateway wiring is included. Actual provider credentials, contracts and sandbox acceptance are still required.


## Actual OID identity runtime and OEnd gateway

The newer rehearsal exercises the existing production OID entrypoint (including the refresh-safe KV wrapper) using Node 24 SQLite-backed D1-style SQL and durable KV operations. It is not a separate identity implementation. It uses only explicitly seeded synthetic identities, temporary independent signing and encryption keys, and a private directory; a process lock prevents two cooperating runtimes sharing a database. The local service permits password login, refresh/logout, bearer verification, self-read, authenticator setup/enable/disable, recovery codes and session operations. It deliberately does not expose registration, email/Google login, account deletion, drive/phone/admin routes, public ingress, or provider credentials.

The local HTTP gateway executes the existing versioned OEnd dispatcher and sends allowlisted requests to the actual OID and Atlas hosts. It denies retired media routes, internal routes and Atlas mutations in the rehearsal. Atlas company setup in the test uses the existing authorized backend in process, then opens the local read-only host. The test verifies actual password sign-in through OEnd, Atlas membership scope, CORS rejection, disabled write routes, and fail-closed identity outage.

The existing production OID bearer verification now denies a token for a missing account and returns 503 when the account lookup fails rather than allowing signature-only access. Existing stable account IDs, refresh token namespaces and gateway paths remain unchanged. Refresh revocation prevents subsequent refresh; already-issued access tokens retain their existing expiry semantics for existing accounts. This is not immediate access-token revocation. The single-process queue in the rehearsal serializes requests; it is not a distributed lock or a production concurrency fix.

Only the schema used in these tests is initialized locally; full real-data migrations, all OID routes, durable email delivery, rate limit atomicity across processes, backup/restore of identity state and secret custody remain release requirements. Do not point the rehearsal at live data. After an abnormal exit a lock file may require operator investigation and removal only after proving no process is using the store. No production deployment or database migration is included.

## Local OBackup manifest storage and jobs

The local SQLite manifest bucket implements only the small-object `put/head/get` contract used by the actual OBackup verified manifest writer. It compares SHA-256, rejects unsafe names, refuses conflicting replacement, supports conditional read-back and persists across restart. Large SQL bytes must use the existing verified archive mechanism, not this small-object adapter. Disk encryption and independent custody remain external requirements.

The local manifest job service persists queue state and a payload digest, uses bounded retries and expiring ownership leases with stale completion fencing, and marks exhausted work dead. The real manifest writer executes the job, and immutable manifest keys make duplicate execution harmless. It is **at-least-once**, not exactly-once delivery. It is intentionally limited to non-financial backup manifest work; no automatic scheduler, notifications, provider retries or ledger jobs are connected. Tests cover restart, expired lease recovery, stale completion, idempotency, corruption, and dead-letter failure. This is not production failover.

### Owned email, records, customer account and cold recovery

- The explicit OID email transport covers email registration/verification, email-code sign-in, password reset and login alerts. Existing hosted Resend stays the default when no transport is configured. A configured transport never falls through after an uncertain result. The encrypted local SQLite outbox uses a separate key, stable idempotency, an immutable synthetic/relay mode, and terminal unknown outcomes. The sendmail interface is tested with a fake local process and fixed sendmail path; real MTA, DNS authentication, TLS, queue monitoring, bounce handling and other OID/admin/support email routes remain operator/integration work. Local queue acceptance is not delivery.
- `src/portable/private-records.mjs` stores bounded immutable encrypted objects and in-app notices; account scopes must be derived by an authenticated server. It is a tested library, not an HTTP storage service or replacement for current production R2/SMS/push integrations. No public object URLs, SMS/FCM execution, or existing customer-data migration.
- `src/portable/customer-account-client.mjs` uses the real versioned gateway for customer sign-in, profile and refresh. The offline tests exercise account creation, verification and password reset through OID separately. This is a loopback Node client, not a shipped web, Android or iOS application.
- `auth-worker/portable/cold-recovery.mjs`: stop and checkpoint synthetic OID, use the shared private witness to exclude cooperating writers, create encrypted snapshot with separate key, store ciphertext and independently record its SHA-256, restore to a new empty private standby directory, then activate with the same synthetic JWT and account-encryption keys. Test verifies an existing refresh session, blocked concurrent activation, no overwrite, bad digest and wrong key. No auto-promotion, stale-lock bypass, live data copy, cross-site fencing or guaranteed RPO/RTO. Keep the primary stopped after cutover; do not start an outdated snapshot. The witness must be shared by every cooperating runtime. Actual multi-site deployment requires external fencing, off-host key custody, off-site archives, recovery exercises, routing and operator approval.
- Run the offline runner with the reviewed Atlas source checkout. No new npm packages; retain production providers and legacy compatibility until real migration, reference audits and production traffic validation prove they can be retired.


### Verified customer records and whole customer-stack recovery

- `createCustomerRecordsHandler` is connected to the portable OEnd gateway only when an owned records store is supplied. Every request checks actual OID identity and verified email; ownership comes exclusively from the identity response. Bounded immutable base64 objects (16 KiB API limit), paginated notices and read marking are available through the Node customer client. Publishing remains a trusted server operation. Cross-origin requests are denied; no production route or browser/mobile UI is installed.
- `openPortableCustomerStack` starts the existing synthetic OID worker, encrypted mail and records stores, and loopback gateway with independent keys under one cooperative shared witness. `snapshotCustomerStack` and `restoreCustomerStack` use the same witness, fixed private database paths, SQLite integrity and synthetic mail/identity checks, a distinct archive key, 16-byte GCM tags, and an independently recorded ciphertext digest. Restore targets a new directory only; the previous active site must be stopped, fenced and checkpointed. The test recovers an existing real OID refresh session, object, notice and synthetic outbox from a cold copy. Store archive and digest off-site and hold keys separately. Atlas, payment state, real mail relay and other production data are not inside this archive. No automatic promotion or cross-site writer fencing is implemented.
- All new authenticated encryption enforces a full 16-byte tag on encryption and decryption; regression tests reject corrupted archive data and shortened mail/records tags. No security scanner exclusions or rule changes.
- Keep Cloudflare as optional DNS/CDN/edge ingress, AWS only for required carrier connectivity, and run portable services on a private Linux host with owned storage. Live transport, backup scheduling, cross-site fencing, operator key custody and the real customer applications still require production integration. Do not convert this synthetic harness into a public server or point it at live databases.

### Operator backup, standby selection and local mail delivery reporting

- The cooperating customer stack now selects a durable site UUID within a private shared witness. First startup selects its site; restored sites receive a fresh UUID. The operator must use compare-and-set promotion with the expected active site and exact independently retained archive digest. Former primaries cannot restart or produce new backups after promotion, even once the new site has stopped. An existing site refuses to start when its active-site witness record is missing; investigate and restore authoritative selection, never silently initialize a replacement witness. This is **not distributed quorum or fencing**: all cooperating processes must use the same reliable shared filesystem witness; never copy the authority file or duplicate site identity. Before any production cross-site promotion, independently fence the old server and confirm recovery freshness.
- `customer-backup-vault.mjs` writes identical authenticated ciphertext to at least two distinct private destinations. It uses exclusive, no-replace publication, flushes data and directory metadata, and verifies each copy against the digest. It does not delete or replace a corrupted existing copy. Use a physically independent off-site volume and separately record the digest and archive key (distinct directories on one filesystem are not disaster-independent). A failed multi-copy operation may leave a valid copy; reconcile before retry. The source must be stopped; scheduling does not auto-stop or restart it.
- `mail-relay-operator.mjs` drains a bounded number of relay-mode outbox messages under an exclusive local lock, never retries ambiguous submissions, and exposes aggregate counts, plus trusted local MTA delivery reporting. Message-ID is stable per accepted UUID. Record deferred, delivered and bounced outcomes separately from local MTA acceptance; conflicting terminal outcomes fail closed. No public webhook or arbitrary raw DSN input, no automatic bounce ingestion or delivery guarantee. A trusted operator must reconcile MTA logs; do not infer delivery from a sendmail exit or allow untrusted mail to submit reports. Only one relay operator should submit, and stale locks may be removed only after proving the old process is fenced. No real email was sent in tests.
- Operator commands (Node 24, a private 0600 JSON config file, absolute paths, key file 0600 with 64 hex characters):
  - `node scripts/portable-customer-operator.mjs backup /private/backup.json` — config: directory, witnessDirectory, keyFile, directories (at least two).
  - `node scripts/portable-customer-operator.mjs restore /private/restore.json` — directory (new target), witnessDirectory, keyFile, backupDirectory, digest (independently recorded).
  - `node scripts/portable-customer-operator.mjs promote /private/promote.json` — directory, witnessDirectory, expectedActiveSite, digest. Confirm source fencing and freshness first. No automatic promotion.
  - `node scripts/portable-customer-operator.mjs mail-drain /private/relay.json --confirm-local-mta` — directory, keyFile, optional limit. Only for a separately provisioned trusted local MTA and relay-mode outbox; never the synthetic stack.
  - `node scripts/portable-customer-operator.mjs mail-report /private/report.json` — directory, keyFile, id, outcome; trusted operator report only.
- Backup, restore and promotion remain synthetic customer-stack operations. Live SQL migration, external MTA provisioning (DNS, SPF/DKIM/DMARC, TLS, reputation and bounce ingestion), actual off-site infrastructure, scheduling, customer web/mobile UI and production cross-site fencing remain separate release gates. No cloud or provider credentials are needed by the offline tests.

### Existing Space account web integration (rehearsal only)

The existing `/account/storage` and `/account/notifications` pages now include a capability-gated customer records panel. It remains hidden when the service is not enabled. It supports bounded synthetic text records and read-marking test notices without persistent browser bearer storage. The new same-origin `/api/customer-records/*` BFF reads the existing host-only session cookie and forwards only its bearer credential to the trusted records binding after exact Origin/Fetch Metadata checks, route allowlisting and body bounds. It requires the synthetic mode response marker for successful operations and projects only the expected response fields. Existing auth, Turnstile, account-session and production routes remain unchanged. The browser BFF does not refresh sessions by itself; the existing account-session flow remains responsible for renewal.

No Wrangler binding or flag is enabled in the integration branch. An isolated rehearsal deployment would require an explicitly trusted `CUSTOMER_RECORDS` fetch binding serving `https://customer-records.internal/v1/customer/*` and `OTYA_CUSTOMER_RECORDS_REHEARSAL=true`, with the same synthetic OID authority used for the session cookie. Do not enable it with real accounts. The test exercises the BFF contract using actual synthetic OID tokens and the local gateway with no cloud services. Full rendered browser acceptance, live data retention/physical erasure and export, larger storage, mobile public app source and production migration are separate requirements. The company-only OWeb and O owner app are not repurposed as customer products.

The synthetic stack now has a private Linux/Node 24 launcher: `node scripts/portable-customer-host.mjs /private/host.json`. The private 0600 configuration contains absolute `directory` and `witnessDirectory`, a `port` (0 for an ephemeral test port or 1024–65535), and `keyFiles` with four separate private files named `jwt`, `identity`, `mail`, `records`; optional `atlasOrigin` is an explicit loopback Atlas server. The launcher binds only IPv4 loopback and shuts down on SIGINT/SIGTERM without deleting state. It does not accept real-account data or enable public ingress. In Next development only, the browser records BFF may use `OTYA_CUSTOMER_RECORDS_REHEARSAL=true` and `OTYA_CUSTOMER_RECORDS_LOOPBACK_ORIGIN=http://127.0.0.1:<port>` to replace the service binding; production cannot use this HTTP adapter. The existing account-session login still requires its own configured identity/security environment and is not replaced or bypassed. The host test verifies synthetic registration and sign-in after a restart.


### Portable records lifecycle, operator notices and recovery freshness

- The private customer API and existing Space BFF now support listing owned objects in bounded pages and deleting individual synthetic records. The customer Node client and Space panel expose those operations. Deletion atomically removes the active ciphertext row and records an account-scoped idempotency tombstone; retries by the same owner succeed, another account cannot read/list/delete it, and the deleted ID cannot be reused. This is logical deletion, not forensic erasure: older archives, SQLite remnants and legal retention require separate erasure and recovery policies. Large binary objects and bulk export remain out of scope.
- The existing notices UI supports paging through more notices. The trusted local operator can publish a notice to a verified synthetic OID account while the stack is stopped and its same active-site witness is held, using a private configuration file. No recipient-spoofable public publish route, SMS broadcast or provider fallback is introduced. Restart the stack before customer access. Example operator command: `node scripts/portable-customer-operator.mjs notice-publish /private/notice.json` (directory, witnessDirectory, keyFile for the records key, owner, id, text). It refuses absent/unverified recipients, a running stack or an inactive site.
- `node scripts/portable-customer-operator.mjs mail-status /private/relay.json` (directory, keyFile) reports aggregate outbox and observed-delivery counts using the existing relay lock; it does not invoke sendmail, retry ambiguous messages or disclose email contents. It requires a previously provisioned relay outbox. Actual MTA setup and delivery remain unverified.
- Each completed cold snapshot records its ciphertext digest on the exclusive active-site witness. Promotion requires that exact latest digest, the expected current site and the matching restored candidate. Older snapshots can still be inspected/restored to an inactive directory but cannot be promoted after a newer digest is recorded or across a prior promotion. A failed replication after a snapshot may leave a latest digest without enough copies; fail closed and repeat a cold backup of the active site rather than silently reverting to an older archive. Existing witnesses without a current digest require a fresh cold snapshot before promotion. The witness cannot establish that a server has stopped outside its cooperating filesystem or that a snapshot includes writes after it was taken; independently fence the old server and verify the actual recovery point.
- The offline integrated test proves pagination, cross-account isolation, tombstone persistence after failover, old-standby rejection, operator notice publication and recovery, mail queue observation and successful identity/Atlas gateway interaction. No live payment, email delivery, data migration, public customer app release or distributed failover occurred.


### Independent OID business email selection

The authenticated staff invitation, verified-account membership event, internal owner report, admin MFA email and approved support-reply handlers now honor the existing explicitly configured `OTYA_EMAIL_TRANSPORT` instead of requiring a Resend key. Hosted Resend remains the default when no independent transport is configured; a configured transport's failure cannot trigger an automatic provider fallback. Existing service-token, identity, role and MFA checks remain on their original paths. The portable outbox accepts at most ten unique validated recipients, two fixed Otya sender identities and only a matching pair of bounded reply-thread headers for a single-recipient support reply; arbitrary header injection is rejected. The sendmail envelope sender is selected from the two fixed Otya addresses. The support recipient validator now accepts ordinary email addresses instead of requiring a literal backslash before the domain dot. The test invokes the actual OID internal handlers with a synthetic mail outbox, fake membership lookup and fake sendmail process; no real email or live administrator enrollment was performed. The MTA and transport binding must still be installed and secured by the operator, and inbound mail/webhook replacement and live delivery acceptance remain release gates.

### Independent backup audit and owned Linux service preparation

- `node scripts/portable-customer-operator.mjs backup-verify /private/verify.json` accepts a private configuration containing the expected archive digest, two to eight distinct backup directories, a separate private scratchDirectory and the archive keyFile. It independently checks each copy against the expected digest, authenticates/decrypts one identical copy, restores into a freshly created private temporary directory and checks its synthetic database integrity. It deletes its temporary verification directory on completion/failure; use an encrypted scratch volume because this is not secure erasure after a crash. It never touches the active site's witness or starts a service. This verifies archive bytes and database consistency, not the custody of every independent application key or all production data. Separate physical failure domains remain an operator responsibility.
- A restored candidate records SHA-256 digests of its three exact database files in its private site marker. In addition to the existing latest archive digest and expected active site, promotion checks those exact database bytes and rejects modification even when SQLite reports a structurally valid database. Existing inactive candidates without file digests must be restored again from the approved archive. Active site records remain compatible and are allowed to change while serving. These checks assume trusted local custody of the site marker and cooperative filesystem witness; they are not remote attestation or distributed fencing.
- `deploy/portable/systemd/` provides a non-root, loopback-only Linux service template and configuration example. The unit has no boot enablement, automatic restart or public listener; the actual startup script reports readiness only after installing shutdown handlers. Tests execute the real launcher, stop it with SIGTERM, and restart the same selected site. On-host installation and sandbox acceptance remain required. No live deployment or production data change is implied.

### Independent Atlas financial record recovery

Run the offline rehearsal against the matching Atlas-Otya #252 revision containing `backend/portable/cold-archive.mjs`. The Atlas backend uses its actual canonical migrations and synthetic business operations (company setup, product, opening stock, cash session, cash sale, ledger). The Atlas recovery CLI now encrypts and verifies bounded cold copies, validates migration history, foreign keys and journal balance, and restores an independent copy without replacing an existing file. Atlas's test confirms the same cash sale idempotency key remains a replay after restoration, with unchanged stock, cash and journal amounts.

The existing OEnd cross-repository gateway test now stops the original services, independently snapshots the synthetic OID store and archives Atlas into two distinct private backup destinations, restores each into a new location, starts the real OID handler and read-only Atlas host, renews the old OID refresh session and verifies Atlas membership with the same subject. It denies a different customer's company access and keeps Atlas mutations disabled. This demonstrates aligned synthetic cold recovery and portable service contracts, not a coordinated production snapshot or automatic financial failover. Independent physical volumes, offsite custody, live business and provider reconciliation, production key custody and distributed write authority are still separate gates. No actual provider transaction or live identity is exercised.

### Customer and staff HTTPS workflow

The cross-repository rehearsal enables only synthetic branch creation with actual Atlas owner/admin authorization, same-origin and idempotency checks. Customer OID sessions do not grant Atlas access. The receipt handoff is an explicit operator helper requiring two verified synthetic OID sessions and a management confirmation; it selects an actual completed Atlas sale and stores a minimal encrypted customer-owned snapshot, with a unique source receipt ID. Exact retries replay and a different customer cannot claim the same receipt. The customer app reads only its own notices, receipts and object index through OEnd. This is not a public receipt issuance endpoint, a refund status feed, an upload/download interface or a production staff-write activation. Refresh-token persistence uses Android Keystore-backed secure storage; the device verifies restored credentials against OID. Physical-device tests, signing, complete pagination UI and approved release remain outstanding.
