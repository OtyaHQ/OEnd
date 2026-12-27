# Otya ecosystem readiness

## Current scope and evidence — 27 December 2026

This section takes precedence over historical entries below. It is an evidence register, not a production-readiness certification.

- **Otya** is the customer application and public brand. The public website is informational only: no sign-in, catalog, checkout or payment execution on the website.
- **Atlas** is the private, company-operated business workspace (existing Opoint runtime/database names are compatibility identifiers). Customer ordering, receipts, inventory, pickup and account activity belong in the customer app and authenticated business APIs. Atlas does not operate a customer wallet or an independent telecom/payment network.
- **OEnd, Otya ID (OID), O and OBackup** remain shared backend, identity, AI and recovery services. Omy Play is retired; historical media, OWeb, multi-tenant and standalone customer-installation proposals are not current product requirements.
- Source is consolidated in three repositories: OEnd, Atlas-Otya and the organization profile. Do not recreate retired repositories solely to match product names.
- All six current and preserved legacy database recovery bookmarks and portable SQL archives have been verified in private storage. Archive integrity is not restore certification. Isolated restoration, application integrity, access controls, off-provider recovery, and recovery-time objectives remain separate acceptance gates. Do not delete or overwrite databases on the basis of an export alone.
- The coordinated customer and Atlas release remains gated on authenticated acceptance, actual device behavior, migrations, receipts and operational integrity. Do not treat successful CI as proof of live delivery. Public and private MCP activation remains independently gated. Production provider credentials and payment execution must not be exposed or activated as a side effect of dependency or documentation changes.
- Continue the Cloudflare-first deployment model and use external providers only where needed. Respect explicit production authorization, least privilege and cost constraints.

### Latest database, AI and SMS evidence

- Read-only checks against all eight D1 databases returned successful `quick_check` results and no foreign-key violations over 284 tables. This does not substitute for an isolated restore of the archived SQL or application-level acceptance. No production database was overwritten.
- The legacy AI gateway now requires authentication; the active gateway already required it and was left unchanged. PR #598 replaced a retired text model in the O Worker configuration and fallback code; source and security checks passed. Release verification requires a new successful production deployment and a fresh Cloudflare binding check, followed by controlled inference acceptance. No production inference success is claimed by this entry.
- The OID SMS integration remains intentionally fail-closed: provider access is available, the approved personal account has credit, and the username, password and callback secret bindings are present. The provider delivery-report URL has a legacy 48-character token; the current runtime requires 64 lowercase hexadecimal characters. Synchronize a newly generated token in Secrets Store and the provider dashboard without logging or exporting either value. Query-string redaction is enabled on OID and OEnd. Confirm authenticated balance and delivery-receipt behavior before enabling sends. Inbound forwarding is separate and is not required for delivery reports.
- The scoped O release uses the existing explicit production deployment workflow. Its dependency plan includes private OBackup; it does not authorize an OEnd, OID, or Atlas release. Record actual workflow results and verify the running O report model before closing the release gate.

## Historical evidence (superseded where inconsistent)

The earlier register is retained for traceability. Names, product plans, repository links, database counts and implementation statuses below reflect their original dates, not the current production inventory.

Base register dated 2026-09-11; production evidence is supplemented through 2026-11-26. This is a coverage register, not certification or a claim of complete testing. Source checks, builds, live configuration, and device behavior are different evidence levels. Every area below remains open until its acceptance checks have evidence.

| Area | Evidence / known gap | Acceptance needed |
| --- | --- | --- |
| Brand, navigation, mobile readability | Shared brand assets; cross-host navigation corrected; small labels remain on other screens | Review every reachable screen in light/dark themes, small phones and enlarged text |
| Onboarding and permissions | Notification initialization and permission handling changed in source | Fresh install, upgrade, denied permission, later permission grant |
| Music and video | Playback and media-session implementations exist; reported notification failure unresolved on a device | Playback, lock screen, background, interruptions, Bluetooth, queue, seek, resume |
| Library and search | Local-first code exists | Scan, rescan, missing files, large library, offline search, playlists and history |
| Transfer and Together | Both flows exist in app | Two-device connection, disconnect/rejoin, cancellation, session end, authorization |
| Tools, downloads and private media | Existing app areas inventoried | Completion/error alerts, storage denial, low storage, interrupted operations, private-file access |
| Account and admin | OID verified-email/passwordless email, Google sign-in and authenticator/recovery MFA deployed; Telegram account-auth routes retired and smoke-checked as HTTP 410 | Physical-device MFA, session refresh/revoke, logout, deletion, cross-subdomain cookies and authenticated audit-write verification |
| Preferences and activity | Loading/error states corrected; preferences disabled before load | Slow network, failed load, save, re-open, simultaneous sessions |
| Recovery | Daily OBackup dispatch is live. On 2026-11-26 all eight current/legacy D1 Workflow instances completed; each capture step succeeded and wrote a private R2 Time Travel manifest with size/ETag/SHA-256 read-back verification. Manifests remain `restoreCertified: false`; this is not a portable SQL archive. | Monitor the eight-database daily cycle; complete per-production-database isolated restore rehearsals and application integrity checks; decide/approve a portable archive method and document RPO/RTO |
| Notifications | Release/current-session notices exist; durable notification-event + per-user read-receipt schema/API now exists in source; FCM delivery evidence added to queue consumer | Apply Core migration, verify real account/global inbox behavior, signed email webhook delivery, push foreground/background/terminated, taps and media controls |
| Next and support | OEnd owns Telegram bot/webhook secrets for outbound announcements, posts, product/release updates and event notices; no Telegram identity or OTP flows | Verify public channel publishing and notification delivery; ensure account, identity, sign-in and OTP paths remain disabled |
| Cloudflare | Explicit deploy authority and service bindings exist; Core migration integrity gate and read-only operations-readiness workflow added | Deploy current validated source, verify migration ledger/Time Travel, inspect live errors and scheduled readiness result |
| Resend | Recent delivery evidence exists; webhook enabled and redirect removed | Verify a real signed webhook event reaches storage |
| Firebase and Telegram | FCM delivery outcomes are recorded by the backend; Telegram remains an OEnd-owned outbound communications transport | Device token lifecycle, invalid-token cleanup, real FCM delivery, and live Telegram announcement/event publication verification |
| Releases and updates | Release workflow and guarded Telegram announcement path exist; no new public app release asserted here | CI build, signatures, APK install/upgrade, R2 integrity, release metadata, rollback |
| Performance | No current device measurements | Startup, frame timing, memory, battery, network usage, large-library workloads |
| Security and privacy | Targeted boundaries, secret ownership, migration destructive-SQL guard and first security-event producers exist | Session isolation, authorization boundaries, rate limits, vault, restore, retention/account deletion, broader Auth security-event coverage |
| Operations and recovery | Request analytics, queue consumer, health email alerts, durable queue delivery evidence, incident/recovery transition records, migration checks and recovery runbook now exist in source | Deploy/apply migration, verify queue evidence and incident records live, add backlog/quota evidence, perform restore rehearsal, validate rollback procedure |
| Documentation and public claims | Multiple public/account surfaces exist; operations recovery runbook added | Match every feature claim to working behavior; remove internal implementation narration from public surfaces |

## Latest implementation changes

- Core migration `0007_operations_and_notifications.sql` adds durable notification events, per-user notification read receipts, privacy-safe security events, operational incidents and push-queue delivery evidence. It is additive and is not proof that production has been migrated.
- `/api/notifications` now has authenticated source support for account/global notification history and per-user read/unread state. Release availability and Pro-expiry producers can persist durable events after the Core migration is live.
- The Core push queue now records success, failure, transient failure, stale-token removal and retry outcomes while preserving the existing no-replay rule after partial broadcast success.
- Admin session elevation/end now produce privacy-safe Core security events without recording OTPs, passwords, raw IP addresses or message bodies. Admin stats can surface recent security/operational events and 24-hour push delivery aggregates after migration.
- Production health monitoring now records only incident/recovery transitions, while the existing KV incident signature prevents five-minute heartbeat spam.
- Repository migration discipline is checked in CI. Explicit Core production deploys validate and apply pending Core D1 migrations before Worker promotion. Auth migrations remain visibility-only while the preserved-schema repair path still exists.
- `Otya Operations Readiness` is a read-only scheduled/manual workflow checking migration drift and D1 Time Travel availability; it never restores a database.
- `docs/OPERATIONS_RECOVERY_RUNBOOK.md` documents the operator decision gate for code rollback vs configuration repair vs queue/provider issues vs a destructive D1 restore.
- Telegram Core/Next discussion routing and loop guards are implemented in source and covered by tests; live verification still requires an explicit production deployment and correct Telegram channel/discussion admin permissions.

## Current delivery boundary

Local commits are not proof of production deployment. No category is marked universally complete. The new Core operations migration, durable notification API, queue evidence, security/operational events and recovery checks must still pass the newest CI head and then be explicitly deployed before they can be described as live. Android/device behavior also remains a separate evidence level and must not be inferred from server-source validation.

## Server repository verification — 2026-09-12

This pass reconciled main at `792bf50` before editing. Core configuration and migration-layout checks, all 245 core tests, 11 auth-worker tests and 20 AI-worker tests passed. Auth typechecking and AI packaging dry-run passed. These are local checks, not proof of production deployment or device delivery.

Fixed account notification visibility: device-only records are excluded from listing, unread counts, bulk read updates and individual lookups. New device-targeted inbox writes require a user identity. SQLite regression fixtures exercise the actual route queries with own-account, other-account, global and device-only records.

Shared auth verification now supplies an eight-second abort signal and rejects malformed success responses. Oversized notification, security and operational JSON remains parseable within the storage limit instead of being cut mid-document. Runtime worker logging has the same behavior.

Remaining release acceptance evidence: deployed commit and production migrations; authenticated account/admin flows; Firebase delivery during playback/background use; Resend delivery and Telegram rendering; Android download/update installation; recovery drill and sustained-load measurements. This pass does not certify every feature or replace those live checks.


## Verified production update — 2026-11-23

This section supersedes the 18 November deployment snapshot where the two differ. It records observed production evidence, not a blanket certification of every product feature.

### Production runtime and identity

- The production release workflow deployed and verified the six canonical Cloudflare Workers: `o`, `obackup`, `oend`, `oid`, `omy` and `opoint`. The follow-up release also passed the live smoke suite after adding an explicit Telegram-auth retirement check.
- The former `omy-play` Worker is deleted. The canonical runtime is `omy`; this is a rename, not a rollback. The `Omy_Play` repository remains the media product source repository.
- OID no longer has Telegram Login secrets, Telegram Mini App token bindings, the Telegram Login username or redirect variables. The public retired Telegram-auth endpoint returned HTTP 410 in the production smoke workflow. OEnd retains its Telegram bot token and webhook secret for outbound announcements, posts, product/release updates and event notices only. The allowlisted OID admin step-up also rejects accounts without a verified email before email OTP plus TOTP/recovery verification.
- The O app owner-device enrollment change is merged to `main`: verified email OTP must be followed by TOTP or a single-use recovery code before the device-bound owner grant. Flutter analysis, all 19 tests, Android debug build and APK-output verification passed. This is not a signed production APK publication.
- OHub and Opoint documentation now state that Telegram is outbound communications only and cannot be used for account linking, identity, sign-in, recovery or OTP delivery.

### Cloudflare edge and service posture

- `otya.site` has the managed Cloudflare Free Ruleset plus a custom WAF baseline: verified bots are skipped from the managed/rate-limit phases, medium threat-score requests are challenged, and high threat-score requests are blocked.
- `otya.site` has one Free-plan edge rate-limit rule for identity, owner/admin and AI chat paths (20 requests per 10 seconds per source IP/colo). Public content, Opoint business-operation routes and Omy download routes are outside this rule.
- `petersmartlink.com` retains its existing custom WAF and edge rate-limit rules as a compatibility domain. Do not remove that zone until app versions, OAuth callbacks, email paths, downloads and existing sessions are proven migrated.
- Opoint provider/payment execution and Opoint AI remain disabled. O's AI Search remains paused pending provider review.

### Backups and remaining recovery gate

- OBackup has eight D1 bindings covering five current product databases and three legacy databases, with three private R2 destinations. The first manual eight-instance run completed and every bookmark manifest passed R2 read-after-write and SHA-256 verification.
- The current backup mode stores Cloudflare D1 Time Travel bookmark metadata, not SQL dumps. The account is on Workers Free with seven-day native Time Travel retention. Every current manifest is explicitly `restoreCertified: false`.
- The O Worker has one hourly Cron (`0 * * * *`) and a verified `OBACKUP_WORKFLOW` binding to the private `obackup` Workflow. The dispatcher is configured to create eight deterministic instances at 04:00 UTC. The first scheduled run on 24 November 2026 must be checked for all eight instance IDs and successful completion; configuration is not proof of a successful scheduled run.
- A separate SQL-export workflow has no configured `OTYA_D1_BACKUP_API_TOKEN` and has failed its credential gate before export. Cloudflare's D1 export API requires account-wide D1 Write permission; no such token has been created. Do not move this broad credential into GitHub or provision it without an explicit owner risk decision. A disposable restore rehearsal and portable SQL archive are still outstanding.

### Repository integration and branch hygiene

- Merged: OEnd Telegram retirement and production cutover; O app trusted-device email-plus-authenticator/recovery flow; OHub Telegram communications-only policy; Opoint Telegram identity/financial-OTP policy.
- Closed as superseded or incompatible: OEnd PRs #368, #369, #280 and #295; Omy Play PR #201 (Gradle 9.9.2 wrapper-only change fails with the current pinned Flutter 3.32.8 toolchain); OHub duplicate policy PR #26.
- Preserved for reviewed extraction: OEnd #275 verified primary-email-change feature (must remove Telegram OTP); OEnd #301 isolated OID staging (stale closed base and no live staging resources); #303 historical runtime migration, #300 domain cutover, #277 domain portability, #281 AI isolation and #278/#279 architecture work; Opoint #166 workspace feature; Omy Play #179 coordinated Android toolchain work.
- Closed pull requests were not physically deleted. The connected GitHub controls used here can merge/close and update refs but do not expose a safe branch-ref deletion action. Do not bulk-delete refs until each branch is reconciled and unique commits are preserved.

### Current release acceptance gaps

- Physical-device testing and performance measurements remain open: startup, frame timing, memory, battery, local-library scale, offline behavior, playback interruptions and background operation.
- Omy's Android toolchain refresh is not merged; the isolated Gradle 9.9.2 update failed against the pinned Flutter 3.32.8 toolchain. Do not merge a wrapper-only upgrade.
- No signed production APK or store publication is asserted by this update. Debug APK CI is not release signing or install/upgrade evidence.
- Resend real signed webhook delivery, Telegram public-channel end-to-end publication, FCM delivery across foreground/background/terminated states, and Opoint provider sandbox/production readiness remain separate acceptance items.
- Do not delete legacy D1 databases or their backups until row-level reconciliation, retention review and an isolated restore rehearsal are recorded. Do not merge or delete large feature branches solely to reduce branch count; preserve unique implementation work and reconcile it into `main` through reviewed PRs.



## Verified operational update — 2026-11-26

This addendum records current evidence checked against the live Cloudflare account and the current GitHub repositories. It supersedes only the recovery-cycle and repository-surface statements above where newer evidence is available; it does not certify the entire ecosystem.

### OBackup — current-day live evidence

At 04:00 UTC on 2026-11-26, the private `obackup` Workflow completed all eight expected instances:

| Instance | D1 database | Result |
| --- | --- | --- |
| `o-backup-2026-11-26-oend` | `otya-end-db` | Complete; capture step succeeded |
| `o-backup-2026-11-26-oid` | `otya-id-db` | Complete; capture step succeeded |
| `o-backup-2026-11-26-o` | `o-prod-db` | Complete; capture step succeeded |
| `o-backup-2026-11-26-opoint` | `opoint-prod-db` | Complete; capture step succeeded |
| `o-backup-2026-11-26-omy` | `omy-prod-db` | Complete; capture step succeeded |
| `o-backup-2026-11-26-legacy-omy` | `omy-play-prod-db` | Complete; capture step succeeded |
| `o-backup-2026-11-26-legacy-core` | `otya-store-db` | Complete; capture step succeeded |
| `o-backup-2026-11-26-legacy-auth` | `otya-auth-db` | Complete; capture step succeeded |

The Cloudflare Workflow summary reported 32 completed instances and zero queued, running or errored instances at the time of inspection. All eight run details returned a successful capture step with no error, a manifest object key, and manifest byte count, ETag and SHA-256 values. The capture implementation also reads each R2 manifest back and compares its content and SHA-256 with the uploaded content.

These objects are D1 Time Travel bookmark manifests, not independent SQL exports. The live outputs explicitly retain `restoreCertified: false`. The account's documented seven-day native Time Travel window therefore remains an important recovery limit. A disposable-D1 restore rehearsal was documented on 2026-11-24; it did not restore any of the eight production databases. Keep legacy D1 databases and their backup coverage until data reconciliation, retention review and per-database isolated recovery exercises are approved and complete. The SQL-export workflow remains gated because the dedicated broad D1 export permission has not been provisioned; do not create or move an account-wide D1 Write credential without a separate risk decision.

### Website and public repository ownership

- `OHub` is the public developer/partner documentation repository. The special `.github` repository remains the organization profile/community surface.
- The new `OWeb` repository exists but is empty: it has no commit or `main` branch content. The live Cloudflare Worker inventory contains the six canonical Workers (`o`, `obackup`, `oend`, `oid`, `omy`, `opoint`) and no `oweb` Worker; the separate Opoint staging Worker set is also absent from that inventory. The corporate website hostname therefore remains on the existing OEnd deployment until OWeb is implemented, staged and accepted.
- Do not attach or move `otya.site`, `www.otya.site`, `docs.otya.site` or `status.otya.site` to a not-yet-built Worker. Keep OEnd as the owner of `api.otya.site` and `space.otya.site` as designed. Repository existence is not website readiness.

### Current application and integration gates

- OEnd PR [#407 — host-only browser sessions](https://github.com/OtyaHQ/OEnd/pull/407) adds exact-host cookies and same-origin checks. Its code checks passed, but the PR explicitly requires staging login/refresh/logout, admin MFA, Opoint mutation, Set-Cookie inspection and sibling-subdomain rejection tests before merge and production deployment. Treat this as staging-ready work, not a production cutover.
- Opoint's current Flutter CI builds a debug Android APK and a web bundle; it is not a signed Play Store release pipeline. The browser session is still a placeholder pending the host-only BFF and staging acceptance. Keep phone verification, payment/provider execution and AI execution disabled until their own gates pass.
- Opoint production schema was checked read-only on 2026-11-26. The live `opoint-prod-db` migration ledger contains exactly `0001` through `0011`; all 11 version/checksum pairs match the current `main` production migration runner. Source migrations `0012_branch_operations_metadata` and `0013_company_governance_compliance` are present in `main` but are not applied in production. Do not claim their branch metadata or governance/compliance tables are live.
- The production migration workflow is manual and requires a fresh SQL export, private-R2 upload/read-back checksum verification, reviewed migration checksum/preflight, then Worker deployment under the `production` environment with explicit `DEPLOY` input. The isolated staging workflow requires the `otya-id-staging` Worker and dedicated staging credentials; the 2026-11-26 live Worker inventory contained no separate Opoint staging Worker. No production migration or staging deployment was run during this audit.
- OEnd PR [#393 — product email routing](https://github.com/OtyaHQ/OEnd/pull/393) and Opoint PR [#178 — staff lifecycle email outbox](https://github.com/OtyaHQ/OPoint/pull/178) remain an ordered integration dependency. Both are draft and currently diverged from their target `main` branches. The Opoint database already has the `outbox_events` table required by #178, but the event producer/dispatcher is not merged or deployed. The OID private notification routes and campaign tables in #393 are likewise not live. The `PRODUCT_UPDATE_SERVICE_TOKEN` Secret Store record exists and is active; this alone does not mean the routes are deployed.
- The live `otya-id-db` migration ledger currently has four SQL migrations through `20261125_phone_verification_challenges.sql`. At the 2026-11-26 read-only inspection, none of `user_consents`, `consent_events`, `product_update_campaigns` or `product_update_deliveries` existed yet. OID's runtime consent initializer creates its consent tables lazily; PR [#409](https://github.com/OtyaHQ/OEnd/pull/409) aligned that initializer's foreign keys and boolean constraint with the explicit schema migration and was merged as source/tests only. The next explicit OID migration must be applied through the guarded deployment workflow, then consent GET/PATCH, registration persistence, account deletion and default-off behavior must be tested against real staging data.
- **Promotional email remains disabled.** The published `otya-updates-1` template contains Resend's `RESEND_UNSUBSCRIBE_URL` placeholder. PR #393 calls the individual `/emails` endpoint, not Broadcasts, and its proposed payload does not provide an Otya-owned unsubscribe URL or `List-Unsubscribe` / `List-Unsubscribe-Post` headers. Resend documents that `/emails` marketing sends need a visible unsubscribe link and both headers; Broadcasts manage the unsubscribe link when using the placeholder ([Resend guidance](https://resend.com/pricing)). Otya has no implemented signed unsubscribe/suppression endpoint yet. Before any promotional campaign can run, implement opaque signed recipient tokens, GET confirmation that does not unsubscribe, one-click POST handling, immediate send-time suppression, unsubscribe event reconciliation, a visible footer link and the required headers; test the full flow including revoked consent and replay. Do not rely on the user's account settings link alone.
- The Opoint staff lifecycle outbox design in #178 is directionally sound: acceptance/status-change intents are inserted atomically with membership changes, then processed with bounded retries and dead-lettering. Before merge, ensure event keys are deterministic/idempotent for retrying the same business transition (not derived only from a fresh request ID), handle membership/company names from trusted database records, test duplicate/replayed event delivery, and verify the OID event endpoint returns a durable acceptance.
- Shared Resend delivery is still not a complete durable end-to-end messaging platform. The communications standard records that most sends are synchronous and the signed webhook currently stores limited provider metadata rather than a full per-message delivery state machine. Support address forwarding is configured, but active mailbox monitoring and response ownership still need confirmation.
- Omy source version and public release version are not interchangeable: current source is `1.1.0+8`; the latest known published GitHub release remains `v1.1.0+6`. A new signed release and real-device install/upgrade acceptance have not been demonstrated by the source build checks.

### Company and real-world operations

Software readiness does not establish legal incorporation, tax registration, bank/treasury readiness, insurance, employment compliance, supplier contracts or privacy-regulator filings. Keep those as evidence-based external workstreams and do not represent Otya as a fully operational incorporated company until the relevant official documents and qualified review confirm it.

## Ecosystem execution snapshot — 2026-11-18

This is a dated engineering snapshot, not a release certificate. "Merged" means code is in the repository; it does not mean that a production Worker, database, mobile application or public endpoint has been deployed and verified.

### Merged code and repository checks

- **Otya End:** PR #286 moved automated mail to the verified `noreply@otya.site` sender. PR #287 set `otya.site` as the canonical public URL for the surfaces covered by that change. PR #293 moved public support, account-deletion, legal and security contacts to `support@otya.site`, while preserving legacy support-inbox lookup. Their validation/security checks passed; the latest main validation and security workflows also passed after the support migration.
- **OHub:** PR #16 updated the private vulnerability-reporting contact to `support@otya.site`. PR #17 is open as a draft: the public Postman collection and scheduled smoke checks target the canonical domain, but the new live-host workflow has not run successfully and must not be treated as public HTTP acceptance.
- The public product map remains **Otya**, **OtyaPoint**, **Omy Play**, **O**, **Otya ID**, **Otya Control**, **OEnd**, and **OHub**. The parent-company registration status must continue to be described accurately as in progress until legal registration is complete.

### Open product work

- **Otya End domain portability — PR #277:** the large hostname-routing, auth/session and public-surface migration is open as a draft and currently conflicts with the newer main-branch work. It is 268 commits ahead and 5 main commits behind the original base; it must be reconciled with the merged email, support, readiness and canonical-URL changes, then pass host-role, sign-in/session, redirect, API, docs, status, Space, asset, webhook and recovery tests. New Worker host attachments were observed in Cloudflare; attachment alone is not proof of public HTTP or authenticated end-to-end behavior.
- **OtyaPoint — PR #143:** the private company-operations foundation has passing backend and security checks on its branch. It provides separate Retail and Mobile Money work assignments, branch-specific cash/float ledgers and branch stock foundations. Production D1 is still at migration 0009; migrations 0010 and 0011 remain unapplied. Do not migrate until the owner confirms branch mapping, opening balances, staff/work-area assignments and product stock, and a verified backup/rollback and initial owner setup exist. Provider write operations remain disabled.
- **Omy Play — PR #186:** the canonical Otya host, shared exact-host allow-list, account identity migration and isolated staging backend are prepared on the draft branch. Backend checks/release guard, strict Flutter analysis, the full Flutter test suite, Firebase configuration check, debug APK identity verification, release-mode ARM64 build and binary-size verification all passed on commit `6beaa5f6e3f4fafd2f7c07f713ade3b01f297417`. The CI used a generated debug signing key and did not publish an artifact; this is not a production release. There is no dedicated Omy Play production Worker/D1 deployment, production signing evidence or physical-device acceptance yet. Offline/local playback remains distinct from online-service availability. The older API-only PR #182 is closed as superseded by #186; useful toolchain work remains retained in draft PR #179 for later consolidation.
- **O / owner AI:** PR #26 centralizes the owner app's Otya endpoints and adds HTTPS/exact-host contract tests; it remains a draft because fresh CI on the newest test commit and real owner-device authentication tests are still outstanding. Owner privileges and high-impact actions remain approval-gated.
- **OHub:** public docs are separated from private operational data. The new canonical smoke-check PR must pass against the actual public hostnames before those checks are treated as a live-domain verification.

### Production controls and cutover rules

1. Keep `otya.site` as the canonical public identity. Retain `petersmartlink.com` only as a controlled compatibility alias until app versions, OAuth callbacks, email paths, downloads and existing sessions are proven migrated. Do not delete its zone or Worker bindings as a shortcut.
2. Do not describe a CI build, branch merge, Worker custom-domain attachment or green staging test as a production release. Record the deployed Worker version, migrations, public endpoint smoke results and device acceptance separately.
3. Never mix shop cash, retail stock, mobile-money cash, MTN/Airtel provider float or provider-confirmed transactions. Staff membership does not grant every work area; Retail and Mobile Money need separate branch-scoped assignments and server-enforced duties.
4. Do not enable live provider payment/write endpoints until provider contracts, approvals, credentials, reconciliation and sandbox-to-production acceptance are complete. Operator-entered transactions are not provider-confirmed transactions.
5. Do not apply production D1 migrations without a fresh export/backup, migration review, owner-approved mapping of existing records, rollback plan and post-migration integrity tests.
6. Do not publish a mobile release until release signing, package identity, immutable artifact evidence, install/upgrade tests and physical-device acceptance pass. Test/debug-signed APKs are not store/public release artifacts.
7. Otya End production deployment uses an explicit release gate. A successful validation workflow alone does not deploy the Workers. Run a production deployment only after the domain migration is reconciled and the component's bindings, secrets, migrations, routing and rollback are reviewed.

### Verified deployment boundary at this snapshot

The Cloudflare account showed the Otya Core, Otya Auth, Otya Next and OtyaPoint Workers with production versions last deployed on 2026-11-10. The 2026-11-18 repository merges and passing main-branch checks did not establish a newer production Worker deployment. Omy Play and OtyaPoint had staging resources; Omy Play did not yet have its own dedicated production Worker/database. No production OtyaPoint branch/agency schema migration, live provider payment action, signing-key publication or store submission was performed in this pass.

This snapshot should be refreshed only when new evidence exists. Keep code checks, staged deployment, live production checks and real-device acceptance as separate evidence states.


## OWeb and customer-owned Opoint architecture update — 2026-12-01

This addendum supersedes the earlier website-ownership and repository-empty statements above where they conflict. It records the product decision and GitHub source state; it is not a production deployment or readiness certificate.

### Accepted product boundary

- **Otya Engine** is an application platform/runtime foundation, not an operating system. It runs on an OS or supported host runtime and provides reusable application capabilities, host adapters, packaging and lifecycle tools.
- **Opoint** is a separately installable business-application distribution built on the Engine.
- **OWeb** is the authenticated browser workspace for Opoint users working from computers and other browser-enabled devices. It is not the public Otya corporate website and not a native desktop executable.
- Each standalone customer company owns its own Opoint/OWeb installation, host, domain, database, secrets and provider accounts. No shared cross-customer Otya runtime/database is the default.
- The existing Otya-operated Opoint deployment using Cloudflare D1 and OEnd/OID remains a separate compatibility profile and is not changed by this work.
- The corporate Otya website stays on its existing OEnd asset routes. Do not move otya.site, www, docs or status hostnames into OWeb. Any corporate-site source/hostname extraction requires a separate approved decision.
- OWeb must call the matching Opoint API through a secure same-origin session/BFF. It must not connect directly to the primary business database. For a standalone installation, the local Opoint identity/session is the default; OEnd/OID is optional, not mandatory.
- Opoint Android, OWeb browser workspace and a future native Windows/macOS/Linux desktop app are separate client deliverables. The existing Flutter Web target is a migration reference; there should ultimately be one canonical browser workspace.

### Verified repository state

- OtyaHQ/OWeb was initially empty and now has a dependency-free responsive browser-workspace shell on main: public config validation, safe URL rules, static build script, five tests and CI. It deliberately makes no live API calls and has no authentication/session implementation yet.
- OWeb draft PR [#1](https://github.com/OtyaHQ/OWeb/pull/1) adds static preview archive packaging/upload to CI. Run [46663127280](https://github.com/OtyaHQ/OWeb/actions/runs/46663127280) passed syntax, tests, build, artifact validation and upload. The preview archive is unsigned and short-lived, not a production release.
- Otya Engine draft PR [#14](https://github.com/OtyaHQ/Otya/pull/14) adds the initial otya.distribution/v1 descriptor parser and otya distribution check CLI, separate from Cloudflare deployment manifests. Engine CI run [46664829296](https://github.com/OtyaHQ/Otya/actions/runs/46664829296) passed formatting, Clippy, workspace tests, explicit Opoint/OWeb descriptor CLI validation, release build and Rust 1.85 minimum-version checks. The PR remains draft/unmerged; signed packages and the installer do not exist yet.
- Opoint draft PR [#185](https://github.com/OtyaHQ/OPoint/pull/185) documents the separate customer-owned profile without changing current D1/OEnd/OID production resources.
- Opoint issue [#186](https://github.com/OtyaHQ/OPoint/issues/186) tracks a future native desktop client; [#187](https://github.com/OtyaHQ/OPoint/issues/187) resolves the canonical OWeb browser workspace and Flutter Web migration; [#188](https://github.com/OtyaHQ/OPoint/issues/188) tracks the customer-selected relational database adapters. The Engine's SQLite KV storage is not an Opoint business database adapter.
- OEnd draft PR [#423](https://github.com/OtyaHQ/OEnd/pull/423) marks the old OWeb corporate-site extraction plan as superseded and defines the OWeb customer-installed Opoint workspace boundary.

### Current gaps and safety gates

- No OWeb live Opoint API integration, browser login/session BFF, workspace feature screens, signed customer package or production customer installation exists yet.
- The existing Opoint API/schema is D1/SQLite-specific. The staged Python Worker currently mirrors only health and capability routes; it is not a full business API or database abstraction. Customer-managed PostgreSQL needs a distinct Opoint repository/transaction adapter and independent migration/conformance tests. D1 remains the current Otya ecosystem profile.
- Otya Engine's initial distribution descriptor is not a package manager or installer. Signature/provenance verification, dependency resolution, install preview, customer approval, backup/restore and staged rollback are still unimplemented.
- The .ot language compiler/toolchain is a separate future layer targeting a language-neutral Engine runtime ABI; it is not part of the currently implemented Engine prototype.
- The native Opoint desktop app is not yet built or packaged. Do not label OWeb as a native desktop app.
- No production Worker, database, secret, DNS/custom-domain route, identity binding, customer resource or payment-provider configuration was changed by these documentation/code tasks.

Keep source merges, CI validation, customer-owned staging installs, existing Otya production traffic and real-device acceptance as separate evidence states.
