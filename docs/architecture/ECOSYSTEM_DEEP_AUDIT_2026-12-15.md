# Otya ecosystem deep audit and prioritized delivery plan

**Snapshot date:** 15 December 2026  
**Scope:** OEnd, OID (inside OEnd/auth-worker), O, Omy Play, Opoint, OWeb, OHub and Otya Engine.  
**Purpose:** establish a source-backed view of product maturity, cross-repository dependencies, delivery risks and release acceptance. This is an engineering assessment, not a production security certification.

## 1. Executive assessment

The Otya ecosystem is active and has substantial engineering foundations. The immediate weakness is not simply missing functionality: it is the coordination of several product boundaries, draft implementation branches and stale operational records. Important work is being developed in parallel, but the main branches and production environments do not yet consistently contain or prove the integrated result.

The near-term objective should be to make the existing products dependable as one ecosystem before expanding the Engine into a replacement platform. The recommended order is:

1. Reconcile OID's live consent schema and make the shared identity/session contract testable end to end.
2. Reconcile the two overlapping OEnd MCP proposals into one public MCP route plus a separately governed private O capability surface.
3. Complete and stage-test the OWeb same-origin BFF and OID/Opoint session integration.
4. Resolve Firebase project ownership and consent-aware telemetry configuration before enabling more Firebase operations.
5. Complete Opoint's safe company/branch/workforce/retail workflows while provider money movement remains disabled.
6. Refresh the production security, backup, release and brand evidence registers.
7. Keep Otya Engine as a separately gated research and migration programme until it proves parity and reversible adoption.

A green build is useful evidence for the code paths that ran. It is not evidence that a real sign-in, customer workflow, push message, restore, payment or production deployment succeeded.

## 2. Product and service ownership

| Component | Source-of-truth responsibility | Boundary that must remain |
|---|---|---|
| OEnd | Public API gateway, versioned contracts, private service routing, shared notifications and integrations | Not a second product database, public owner UI or unrestricted operations console |
| OID | Shared person account, credentials, verification, recovery, MFA, sessions and consent | Successful login does not grant Opoint company membership or O owner privileges |
| O | Private owner assistant, operational intelligence, approvals and owner-facing device experience | Owner-only data and actions remain server-authorized, step-up protected and audited |
| Omy Play | Local-first music/video, local library, Private area and optional connected media features | Playback and local media must remain useful with the network, Firebase and AI unavailable |
| Opoint | Company membership, branches, workforce, retail, inventory, cash, journals, agency/provider operations | Opoint owns business rules and financial records; provider execution stays gated until certified |
| OWeb | Authenticated browser client for an Opoint installation, with same-origin BFF/session boundary | No direct database/provider access; no duplicate ledger or business authorization |
| OHub | Public developer and partner documentation | Public content only; no private operational material or credentials |
| Otya Engine | Experimental generic runtime, language, package and future management foundation | Must not replace OEnd/OID/product services until capability parity, security review, migration and rollback are proven |

The OEnd product-boundary description and architecture index are the current ecosystem reference points: [OEnd README](https://github.com/OtyaHQ/OEnd/blob/main/README.md) and [OEnd architecture index](https://github.com/OtyaHQ/OEnd/blob/main/docs/architecture/README.md). The index itself states that it is not a production-readiness certificate and was last reviewed on 25 November 2026.

## 3. Highest-priority findings

### P0 — OID live consent schema needs controlled repair

OEnd PR [#446](https://github.com/OtyaHQ/OEnd/pull/446) records a live OID production D1 inspection that found three users but neither the user-consent nor consent-event table, and no migration-ledger entry for the existing 26 November 2026 consent migration. The migration file exists in source: [20261126_user_consent.sql](https://github.com/OtyaHQ/OEnd/blob/main/auth-worker/migrations/20261126_user_consent.sql).

PR #446 adds read-only readiness checks. It does not apply the migration or change production data. This distinction must remain explicit.

**Required sequence:** inspect the current OID schema and migration ledger; reproduce the schema in isolated staging; verify the migration's foreign-key assumptions against the live users table; apply and test the migration in staging; validate the consent read/write endpoints and existing-user defaults; capture backup and rollback evidence; then obtain explicit production change authorization. Do not infer that the source migration has been applied merely because it exists in GitHub.

**Acceptance evidence:** live schema and migration ledger read-back; endpoint tests for accepted, declined and withdrawn consent; existing-user behavior; audit-event correctness; a documented recovery point and post-migration verification.

### P0 — OEnd has overlapping public MCP implementations

OEnd draft [PR #443](https://github.com/OtyaHQ/OEnd/pull/443) adds a public Streamable HTTP MCP server at the API host, OID OAuth/MCP work and a public status tool. Draft [PR #444](https://github.com/OtyaHQ/OEnd/pull/444) separately adds a public MCP implementation at the same public host plus a private O-to-OEnd MCP surface.

These are not independent features that should simply be merged one after the other. Both touch the production router, Wrangler configuration, MCP readiness documentation and public MCP transport/tool catalogue. Each branch is based on the same main snapshot. The public route, protocol lifecycle, feature flags, OAuth resource validation, migrations and test ownership must be reconciled before merge.

The intended trust model is sound if kept separate:
- Public external clients authenticate through OID-issued, resource-bound OAuth grants with PKCE, consent, scopes, expiry, refresh rotation and revocation.
- The private O assistant authenticates as an internal service through its own service binding and narrowly scoped service credential.
- Public tools must never inherit O owner tools, owner memory, Cloudflare/GitHub administration, credentials, payments or direct database access.

Both PR descriptions state that production feature flags remain false and that no deployment or credentials were provisioned. PR #443 also states external OAuth is not yet end-to-end complete. PR #444 describes read-only provider inventory only.

**Required sequence:** agree on one public MCP transport and route owner; keep the private O surface as a separate endpoint and tool registry; define distinct token audiences and service authentication; remove duplicate router/config changes; consolidate migration and audit behavior; then run protocol conformance, consent, scope, tenant-isolation, replay, revocation, quota and audit-failure tests. Keep both public and private flags disabled until staging proof is complete.

### P0 — OWeb sign-in is a promising draft, not a released shared login

OWeb main currently describes a static browser workspace shell. Draft [OWeb PR #5](https://github.com/OtyaHQ/OWeb/pull/5) adds the first authenticated BFF milestone: OID sign-in, host-only Secure/HttpOnly cookies, access verification, refresh handling, logout revocation, identity and company-membership display, and allowlisted read-only Opoint data routes. Its latest observed verification run passed, including syntax/configuration tests, Worker bundle validation and Wrangler dry-run.

The PR remains draft and has not been deployed. The UI is still an identity/membership milestone rather than a complete business workspace. It does not yet provide the full inventory, sales, finance, reports or workforce workflows. The customer-owned installation profile also still needs its own identity adapter, service bindings, provisioning and isolation acceptance.

**Required sequence:** review the BFF session implementation and cookie/origin/CSRF controls; test against isolated real OID and Opoint staging services (not only mocks); verify refresh, logout, session revocation, suspended staff and branch restrictions; then run browser end-to-end tests. Keep business writes disabled until the Opoint API and workflow acceptance tests pass.

### P1 — Firebase project ownership is inconsistent across repositories

The current source configuration describes more than one Firebase identity for the Omy app:

| Source | Project and app metadata | Meaning |
|---|---|---|
| Omy Play current setup | Project **omyplay-otya-prod**, number **181484175543**, app ID **1:181484175543:android:b7eae0234df6eb7e370d32**, package **com.otya.omyplay** | Described by Omy README, Firebase setup guide, client defaults and staging Worker configuration as Omy's dedicated project |
| OEnd production configuration | Project **otya-player**, number **82776565585**, app ID **1:82776565585:android:085cf9b4eecb76e9535570**, package **com.otya.omyplay** | Still pinned by OEnd Wrangler configuration and exact-match config validation; OID also names this project |
| Opoint setup | Android app ID **1:364659191146:android:159ab2c76deafd5628c913**, package **com.otya.opoint**; project ID explicitly marked unverified | Project assignment must be confirmed in Firebase Console before release or server credential creation |

Sources: [Omy Firebase setup](https://github.com/OtyaHQ/Omy/blob/main/docs/FIREBASE_SETUP.md), [Omy Firebase client configuration](https://github.com/OtyaHQ/Omy/blob/main/lib/core/services/firebase_platform_service.dart), [OEnd Wrangler configuration](https://github.com/OtyaHQ/OEnd/blob/main/wrangler.toml), [OEnd config validator](https://github.com/OtyaHQ/OEnd/blob/main/validate-config.mjs), [Opoint Firebase setup](https://github.com/OtyaHQ/OPoint/blob/main/docs/FIREBASE_SETUP.md).

This may reflect a deliberate split between a legacy Otya Player project, OID/Google sign-in or Remote Config and the newer Omy product project. The source alone does not establish that. Do not change IDs or move credentials on assumption.

**Required action:** publish an owner-approved project/app matrix identifying project purpose, Android App ID, package name, OAuth clients, Remote Config owner, App Check registration, FCM sender and service-account owner. Verify each entry in Firebase/Google Cloud Console. Keep Omy and Opoint service credentials separate. Make the OEnd validator enforce the approved matrix after the owner decision, not before.

### P1 — Omy analytics initialization needs an explicit consent gate

Omy's Firebase guide says Analytics is permitted only with a documented consent and data-minimization policy. The inspected client initialization reads the Remote Config feature key **firebaseAnalytics** with a fallback of **true**. The RemoteControlService returns the supplied fallback when a key is missing, and its local configuration begins empty. The Firebase initialization path does not itself consult the consent service before applying that setting.

This creates a first-run/offline configuration risk: absence of a Remote Config key can enable analytics without an explicit local opt-in being demonstrated in that path. The current consent service covers terms, privacy and marketing consent, but the inspected model does not expose a separate analytics consent field.

**Required action:** default analytics collection to disabled; persist a clear analytics preference; enable only after an explicit opt-in where required; make remote config capable of disabling but not silently overriding a user's consent; add cold-start, offline, empty-config and revoke-consent tests. Review Crashlytics and Performance Monitoring collection under the same data-minimization policy.

Omy remains local-first. Its current Firebase guide says FCM token storage is present but outbound FCM sending is not yet enabled; Admin credentials and queued retry/dead-letter delivery remain outstanding. Validate signed Android builds and physical-device playback separately from CI.

### P1 — Opoint is not yet a complete commercial operating platform

Opoint's backend foundations are material: company and branch records, workforce structures, inventory and stock, cash sessions, cash-only sales and a double-entry journal foundation. But its own release documentation makes the remaining boundaries explicit.

The financial posting engine document says its D1 posting primitive is not wired to a public HTTP route and that journal, sales, cash movement and provider-execution flags must remain false. Integration work still includes atomic sale/inventory/journal posting, cash-session validation, reversals/refunds, concurrency and idempotency tests, and approvals for discounts, voids and cash variances.

The product gap register identifies the larger commercial work: multi-branch/outlet/till operations inside the single-company model, staff onboarding, procurement, full accounting close, tax/fiscalisation, returns/refunds, multi-tender POS, provider onboarding, data-protection controls and operational restore. Provider writes and EFRIS remain disabled. The Opoint customer-owned distribution is an approved target architecture, not a released standalone installation. Draft [PR #192](https://github.com/OtyaHQ/OPoint/pull/192) is a PostgreSQL adapter contract spike, not proof of supported production PostgreSQL.

Sources: [Opoint product gap register](https://github.com/OtyaHQ/OPoint/blob/main/docs/PRODUCT_GAP_REGISTER_AND_IMPLEMENTATION_ROADMAP.md), [financial posting engine](https://github.com/OtyaHQ/OPoint/blob/main/docs/FINANCIAL_POSTING_ENGINE.md), [production readiness](https://github.com/OtyaHQ/OPoint/blob/main/docs/production-readiness.md), [distribution model](https://github.com/OtyaHQ/OPoint/blob/main/docs/DISTRIBUTION_MODEL.md).

**Required order:** first prove the safe single-company / multiple-branch workforce and retail journey; then complete sale posting, accounting and reports; then certify each provider independently with contracts, sandbox, signed callbacks, unknown-state handling, idempotency, reversal, reconciliation and legal/compliance acceptance. Do not activate real-money writes to make the product appear more complete.

### P1 — Operational and brand evidence is stale

OEnd's production security baseline is dated 23 November 2026 and describes five repositories, while the current organization includes seven relevant repositories. It also includes time-bound production observations and backup tasks that require fresh read-back before reuse. The architecture index is dated 25 November. O's ecosystem priorities were last updated 13 September. OHub's brand rollout status is dated 21 November.

OHub's owner-approved brand guide identifies 41 official assets for Otya, O, Omy and Opoint. Its last recorded rollout status says the new official asset set had not yet been uploaded to the canonical R2 path or publicly hash-verified, and that deployed app, website, OAuth and launcher surfaces remained unverified. This is an older record, not a live R2 inspection.

**Required action:** create one dated operating register with an owner, last-observed timestamp, source, environment and evidence for every critical control. Refresh Workers, domains, bindings, Access policies, secrets references (never values), database migration ledgers, backup/restore, email/push delivery, Firebase mapping, app signing, OAuth branding and GitHub protections. Verify official brand assets byte-for-byte before changing any production reference; retain old assets for rollback.

### P2 — Otya Engine must remain a staged R&D/migration programme

Otya Engine's main README still labels the platform experimental and not a released OS, production engine or security-certified runtime. Draft [PR #28](https://github.com/OtyaHQ/Otya/pull/28) integrates a .ot compiler/runtime path and has passing Rust CI on its draft head. Draft [PR #26](https://github.com/OtyaHQ/Otya/pull/26) is a much larger foundation change and explicitly proposes consolidating OID, OEnd and O into Engine modules over time. It also explicitly says those existing services must not be shut down until replacement parity and rollback are proven.

That is a strategic migration, not a reason to move existing products or production data now. The Engine PR remains draft and describes authenticated application APIs, identity issuer/token verification, provider/secret lifecycle, durable event delivery, operator console, migration/backup/restore and end-to-end Opoint/Omy integration as unfinished.

**Required action:** freeze a written boundary: Engine may provide generic runtime, package, project and management capabilities; OEnd remains the current ecosystem gateway and OID the current identity authority until a capability-by-capability migration is approved. Keep the Engine roadmap milestone-based. Require a reversible migration, compatibility tests, security review, multi-host restore evidence and independent production acceptance before any service is replaced.

## 4. Pull-request coordination and merge sequence

The current open draft counts observed in the repositories are: OEnd 11, Opoint 1, OWeb 1 and Otya Engine 12; O, Omy and OHub had no open PRs in the inspection. These numbers are a snapshot, not a quality score.

| Workstream | Current branch state | Recommended handling |
|---|---|---|
| OID schema readiness | OEnd #446, draft | Keep read-only until migration repair is separately authorized; finish staging proof |
| Public and private MCP | OEnd #443 and #444, both draft | Reconcile into one public route and a distinct private O registry before merge |
| Shared identity architecture | OEnd #447, draft docs | Use as the approved design reference after product-owner review |
| Corporate homepage refresh | OEnd #448, draft; currently not mergeable in the latest PR metadata | Resolve branch/CI issues and validate corporate-site route and brand assets; do not treat as live |
| OWeb auth/BFF | OWeb #5, draft; latest observed PR verification passed | Review and stage-test against real OID/Opoint services before production |
| PostgreSQL adapter | Opoint #192, draft and not mergeable | Keep as isolated contract spike until the adapter and migration strategy are approved |
| Engine foundation | Otya #2/#14/#18/#20/#23/#24/#25/#26/#28 are a dependent draft stack | Preserve dependency order; do not merge later branches independently of their prerequisites |
| Engine customer-owned model | Otya #12, non-draft | Review separately as architecture/decision documentation; it does not make the runtime production-ready |

Avoid mass-merging, rebasing unrelated stacks onto one another or deleting branches to reduce the queue. For each stack, record its exact base SHA, dependencies, test evidence and migration/rollback effect.

## 5. CI and release evidence

The inspected main-branch CI was green for O, Omy and Opoint's principal test/security workflows, and OHub's public-surface check was green. OWeb's latest successful full validation was on its draft authentication/BFF branch. Otya Engine CI passed on the draft .ot integration branch, including Rust quality/tests and minimum supported Rust compatibility.

There were also important exceptions:
- Opoint's latest main push included a failed dashboard staging deployment workflow (run 49576605068); the run's detailed job evidence was not available in this review. It needs investigation before staging is called healthy.
- OEnd homepage-refresh validation remains a concrete CI blocker: the latest inspected run, 49596018823 on branch head c8b3315c, failed at the “Validate OEnd web” step. Auth and private cross-repository validation were skipped after that failure. Production authorization and deployment jobs were skipped. The cause of the web-validation failure still needs to be read from the job log and fixed; do not treat the branch as passed.
- The OEnd MCP branches are drafts and have not been deployed or enabled.
- The OWeb branch uses mock service bindings for contract tests; a passing mock test is not a successful real OID/Opoint integration.
- No physical-device acceptance was performed for O, Omy or Opoint in this audit.

The connected GitHub integration did not permit a definitive read of branch-protection settings for all repositories. Public ruleset reads showed no ruleset entries for OHub, OWeb and Otya, while classic branch-protection reads were denied. Private repository ruleset reads were also denied by the API. Treat repository protection as **not verified** until an owner checks each repository's GitHub settings and confirms required checks, pull-request policy, bypass rules and deletion/force-push restrictions.

## 6. Delivery sequence and acceptance gates

### Wave 0 — Establish a trustworthy operating baseline
- Refresh OEnd's production security and architecture records with current date, owner and evidence.
- Reconcile the Firebase/Google Cloud project-purpose matrix.
- Record live deployment, migration, backup, restore, app-signing, provider and branch-protection evidence without exposing secrets.
- Resolve the OEnd MCP overlap and the Otya Engine/OEnd ownership decision.

**Exit:** no contradictory project IDs or ownership statements remain unresolved; every release-critical status is marked verified, stale or unknown with a named evidence source.

### Wave 1 — Finish identity and browser sessions
- Reconcile and stage-test OID consent schema and endpoints.
- Complete the OWeb OID/Opoint BFF review and real staging E2E.
- Prove login, refresh, logout, revocation, step-up, suspended membership, branch scope and CSRF/origin rejection.
- Keep Opoint authorization product-owned and server-validated.

**Exit:** a test user can sign in once and enter only products and branches for which server-side entitlements exist; revocation and negative cases pass.

### Wave 2 — Complete the first dependable product journeys
- O: verify owner conversation, operational status, approvals and high-risk action receipts against actual server-side policy.
- Omy: verify offline playback, background/lock-screen behavior, audio focus, device interruption, private media isolation, signed update and explicit telemetry consent.
- Opoint: verify owner/staff onboarding, branch scoping, product/stock, cash session, cash sale, receipt and audit history in isolated staging.
- OWeb: render the same authorized Opoint data via BFF and provide honest empty, denied, unavailable and conflict states.

**Exit:** each product has a complete, demonstrated user journey on supported devices/browsers, not merely compiling screens.

### Wave 3 — Complete Opoint financial and provider controls
- Complete atomic sales/inventory/journal posting and immutable reversal behavior.
- Add accounting close, reconciliation and business reports.
- Certify provider adapters one by one in sandbox and partner UAT.
- Complete applicable Uganda legal, tax, privacy, merchant/agent and provider onboarding.
- Keep feature flags disabled until sign-off.

**Exit:** duplicate requests, retries, provider timeouts, unknown outcomes, callbacks, reversals and daily reconciliation are proven without duplicate value movement.

### Wave 4 — Ship standalone distribution
- Complete the Opoint SQLite/PostgreSQL adapter contract, migrations, installer, upgrade/rollback, backup/restore and supported version matrix.
- Complete OWeb customer-owned identity and local service configuration.
- Produce signed, reproducible packages, checksums/provenance, recovery steps and customer isolation tests.

**Exit:** an isolated customer can install, configure, back up, restore, upgrade and roll back without Otya-hosted OEnd/OID/Firebase dependencies being silently required.

### Wave 5 — Mature the Engine independently
- Deliver small milestone releases for language/compiler, runtime capabilities, resource limits and package lifecycle.
- Complete durable event delivery, operator identity, secret injection and recovery before real application integrations.
- Prove Engine/OEnd/OID parity one capability at a time and keep the rollback route available.

**Exit:** Engine adoption is justified by measured reliability, security and operational improvements—not only architectural centralization.

## 7. Release and architecture guardrails

1. Never merge a source change and describe it as deployed.
2. Never equate a green CI run with real-device, staging or production acceptance.
3. Never let shared OID authentication bypass Opoint company/branch permissions or O owner step-up.
4. Never put browser tokens in localStorage, IndexedDB or public configuration; keep browser sessions host-only and server-managed.
5. Never expose private O tools, infrastructure inventories, provider credentials or owner data on the public MCP registry.
6. Never enable money movement before provider contract, status, idempotency, callbacks, reversals and reconciliation acceptance.
7. Never restore production D1 as a routine test. Use disposable databases for restore rehearsals and follow the OEnd recovery runbook.
8. Never replace existing OEnd/OID/product services with Engine modules until parity, migration, rollback and production evidence exist.
9. Never reuse Firebase, signing, payment, email or service-account credentials between Omy and Opoint.
10. Never switch the official logo set in production until each supplied file is checksum-verified and each deployed surface is inspected.

## 8. Explicitly not verified in this audit

This source review did not directly inspect live Firebase or Google Cloud Console settings, Cloudflare production resources, secret values, Resend delivery, current physical devices, live OID/Opoint user journeys or a production restore. It did not apply migrations, provision credentials, change IAM, change DNS, alter production feature flags, enable MCP, activate payment providers, merge PRs or deploy any Worker.

These items remain evidence requests for the relevant owner/authorized operator. Until read-back or device evidence exists, mark them **unknown**, not complete.

## 9. Primary source register

- [OEnd architecture index](https://github.com/OtyaHQ/OEnd/blob/main/docs/architecture/README.md)
- [OEnd production security baseline](https://github.com/OtyaHQ/OEnd/blob/main/docs/operations/production-security-baseline.md)
- [OEnd operations recovery runbook](https://github.com/OtyaHQ/OEnd/blob/main/docs/OPERATIONS_RECOVERY_RUNBOOK.md)
- [OEnd OID Worker and account-security contract](https://github.com/OtyaHQ/OEnd/tree/main/auth-worker)
- [OEnd MCP implementation readiness](https://github.com/OtyaHQ/OEnd/blob/main/docs/MCP_IMPLEMENTATION_READINESS.md)
- [Omy Firebase setup and privacy boundaries](https://github.com/OtyaHQ/Omy/blob/main/docs/FIREBASE_SETUP.md)
- [Omy local-first product contract](https://github.com/OtyaHQ/Omy/blob/main/README.md)
- [Opoint product gap register](https://github.com/OtyaHQ/OPoint/blob/main/docs/PRODUCT_GAP_REGISTER_AND_IMPLEMENTATION_ROADMAP.md)
- [Opoint financial posting engine](https://github.com/OtyaHQ/OPoint/blob/main/docs/FINANCIAL_POSTING_ENGINE.md)
- [Opoint standalone distribution model](https://github.com/OtyaHQ/OPoint/blob/main/docs/DISTRIBUTION_MODEL.md)
- [OWeb browser workspace and release truth](https://github.com/OtyaHQ/OWeb/blob/main/README.md)
- [O AI execution and evaluation contract](https://github.com/OtyaHQ/O/blob/main/docs/AI_EXECUTION_AND_EVALUATION_CONTRACT.md)
- [OHub official brand asset standard](https://github.com/OtyaHQ/OHub/blob/main/BRAND_IDENTITY.md)
- [Otya Engine experimental platform status](https://github.com/OtyaHQ/Otya/blob/main/README.md)
- [Otya Engine milestone roadmap](https://github.com/OtyaHQ/Otya/blob/main/docs/ROADMAP.md)

---
**Assessment owner:** Otya engineering review  
**Status:** source-backed draft for owner and engineering review; not a production-readiness certificate.
