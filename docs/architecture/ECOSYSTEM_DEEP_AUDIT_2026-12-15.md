# Otya ecosystem deep audit and prioritized delivery plan

**Snapshot date:** 16 December 2026  
**Scope:** OEnd, OID (inside OEnd/auth-worker), O, Omy Play, Opoint, OWeb, OHub and Otya Engine.  
**Purpose:** establish a source-backed view of product maturity, cross-repository dependencies, delivery risks and release acceptance. This is an engineering assessment, not a production security certification.

> **20 December 2026 follow-up:** The production consent schema and Opoint migrations 0012–0013 have been applied and verified since this historical snapshot. See the [mainline consolidation and production release register](../operations/2026-12-20-mainline-consolidation.md) for current evidence, Actions blocker, branch census and retirement gates. The dated audit below is retained as historical evidence.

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

PR #446 adds read-only readiness checks and a Node SQLite integration test that executes the additive migration against a fixture with three synthetic existing accounts. The test verifies existing user rows remain unchanged, new consent defaults are false, CHECK/foreign-key constraints and cascading deletes work, the index exists and reapplication is safe. The PR's OEnd/OID/O validation, Security and Python code-health workflows passed; the production deployment jobs were skipped.

A direct read-only query confirmed that the production OID database still lacks `user_consents` and `consent_events` and the migration ledger entry, with three existing user records. No user rows or production schema were changed. No staging OID database is currently available in the connected Cloudflare account, so PR #446 remains draft. The SQLite fixture is not a substitute for a real staging D1 rehearsal.

**Required sequence:** identify/provision an isolated OID staging D1 with owner approval; apply the migration there; verify the migration ledger, existing-user defaults and consent endpoints; capture backup and rollback evidence; only then obtain explicit production change authorization. Do not infer that the source migration has been applied merely because it exists in GitHub.

**Acceptance evidence:** live schema and migration ledger read-back; endpoint tests for accepted, declined and withdrawn consent; existing-user behavior; audit-event correctness; a documented recovery point and post-migration verification.

### P0 — MCP route overlap consolidated in one review PR

The two proposals were reconciled in [OEnd PR #443](https://github.com/OtyaHQ/OEnd/pull/443), now titled **unify Otya Cloud Connector and private owner operations**. The duplicate public handler from [PR #444](https://github.com/OtyaHQ/OEnd/pull/444) was not carried forward; #444 has been closed as superseded, leaving one public `/mcp` route.

PR #443 retains the OID resource-bound Authorization Code + PKCE S256 connector and a separate private `/internal/ai/mcp` owner surface reached through O's existing service binding. The public tool registry and internal four-tool registry remain separate. Public connector, OID OAuth and internal owner MCP flags all remain false.

The combined branch passed the dedicated MCP tests (including internal owner MCP/client tests), OEnd/OID/O deployment-validation checks, security baseline, CodeQL and Python code-health audit. Opoint/Omy private cross-repository source validation was skipped because the optional read-only checkout path was unavailable; every production deploy job was skipped. No migration, credential or deployment was applied.

**Remaining gates:** keep all flags disabled; provision separate least-privilege reader identities only after approval; complete isolated end-to-end OAuth/consent/revocation and private O service-boundary testing; resolve the Firebase project-purpose map; obtain full cross-repository test evidence and independent review before enablement.

### P0 — OWeb sign-in is a promising draft, not a released shared login

OWeb main currently describes a static browser workspace shell. Draft [OWeb PR #5](https://github.com/OtyaHQ/OWeb/pull/5) adds the first authenticated BFF milestone: OID sign-in, host-only Secure/HttpOnly cookies, access verification, refresh handling, logout revocation, identity and company-membership display, and allowlisted read-only Opoint data routes. Its latest observed verification run passed, including syntax/configuration tests, Worker bundle validation and Wrangler dry-run.

The BFF's personal work-assignment route was corrected from a non-existent Opoint path to the implemented `GET /v1/me/work-assignments` route, with a regression test asserting the obsolete path is never called. OWeb verification passed on the updated head. The PR remains draft and undeployed. The UI is still an identity/membership milestone rather than a complete business workspace; inventory, sales, finance, reports and workforce business screens/writes remain outstanding. The customer-owned installation profile still needs its own identity adapter, service bindings, provisioning and isolation acceptance.

OID's production wrapper was also inspected: it enforces TOTP/recovery verification after password or email-OTP authentication and revokes the new refresh token when the second factor is invalid, missing or unavailable. This resolved the initial source-review suspicion that OWeb's second-factor prompt might be client-only.

**Required sequence:** test the corrected BFF routes and session lifecycle against isolated real OID and Opoint staging services (not only mocks); verify refresh, logout, session revocation, suspended staff and branch restrictions; then run browser end-to-end tests. Keep business writes disabled until the Opoint API and workflow acceptance tests pass.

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

The source review found that Omy's Firebase initialization used Remote Config fallbacks of `true` for both Analytics and Performance Monitoring, while the user's separate app-level telemetry preference was absent. The setting was subsequently implemented in [Omy PR #222](https://github.com/OtyaHQ/Omy/pull/222): a persisted local preference defaults to false, Settings exposes an opt-in switch, the app applies the saved preference before telemetry policy, and both Android manifest collection flags are false. Both SDK collection APIs now require local opt-in; Remote Config can disable collection globally but cannot enable it for a user who has not opted in.

The PR adds a source-contract test and updates the Firebase setup guide. A deeper review then found that overlapping asynchronous Remote Config and user-toggle callbacks could complete out of order. The PR now serializes Firebase policy writes, persists a user's opt-in before enabling either SDK, applies withdrawal immediately and retries a safe local preference snapshot after storage failure. Regression contracts cover queue ordering and persistence-before-enable. The latest runs on 16 December (49732869350, 49732869324 and 49732869311) again failed before recording steps, and job log downloads return `BlobNotFound`; the cause is not established, and Flutter analysis/test/APK build remains unverified. The PR stays draft until full CI evidence is available.

Omy remains local-first. FCM token storage is present but outbound FCM sending remains disabled; Admin credentials and queued retry/dead-letter delivery are still outstanding. Physical-device playback and telemetry withdrawal acceptance remain separate release gates.

### P1 — Opoint is not yet a complete commercial operating platform

Opoint's backend foundations are material: company and branch records, workforce structures, inventory and stock, cash sessions, cash-only sales and a double-entry journal foundation. But its own release documentation makes the remaining boundaries explicit.

The financial posting engine document says its D1 posting primitive is not wired to a public HTTP route and that journal, sales, cash movement and provider-execution flags must remain false. Integration work still includes atomic sale/inventory/journal posting, cash-session validation, reversals/refunds, concurrency and idempotency tests, and approvals for discounts, voids and cash variances.

The product gap register identifies the larger commercial work: multi-branch/outlet/till operations inside the single-company model, staff onboarding, procurement, full accounting close, tax/fiscalisation, returns/refunds, multi-tender POS, provider onboarding, data-protection controls and operational restore. Provider writes and EFRIS remain disabled. The Opoint customer-owned distribution is an approved target architecture, not a released standalone installation. Draft [PR #192](https://github.com/OtyaHQ/OPoint/pull/192) is a PostgreSQL adapter contract spike, not proof of supported production PostgreSQL.

Sources: [Opoint product gap register](https://github.com/OtyaHQ/OPoint/blob/main/docs/PRODUCT_GAP_REGISTER_AND_IMPLEMENTATION_ROADMAP.md), [financial posting engine](https://github.com/OtyaHQ/OPoint/blob/main/docs/FINANCIAL_POSTING_ENGINE.md), [production readiness](https://github.com/OtyaHQ/OPoint/blob/main/docs/production-readiness.md), [distribution model](https://github.com/OtyaHQ/OPoint/blob/main/docs/DISTRIBUTION_MODEL.md).

**Required order:** first prove the safe single-company / multiple-branch workforce and retail journey; then complete sale posting, accounting and reports; then certify each provider independently with contracts, sandbox, signed callbacks, unknown-state handling, idempotency, reversal, reconciliation and legal/compliance acceptance. Do not activate real-money writes to make the product appear more complete.

### P1 — Opoint branch finance and request parsing need stronger contracts

A deeper review of Opoint's canonical backend found that the read-only finance API accepted a branch filter, but journal totals and journal records did not apply it. Commission totals also aggregated across the entire company even when a branch was selected. Supplier directory records are company-owned and have no branch field, so those must be identified as company-wide rather than forced into a branch.

Draft [Opoint PR #198](https://github.com/OtyaHQ/OPoint/pull/198) adds an optional `journal_entries.branch_id` through forward migration 0014. Historical entries are assigned only when the source is unambiguous: retail-sale journals through the matching sale row, and opening-stock journals through the matching stock movement and inventory location. Company-level and unmapped entries remain NULL and branch reports expose the excluded count. Retail journal writes now store branch attribution; ledger, finance journal and commission reads respect branch scope. The migration enforces same-company journal branch ownership, blocks deletion of branches with journal history, and blocks renaming/reassigning a branch while history references it. The generic posting primitive now requires an explicit `BRANCH` or `COMPANY` scope; branch entries require an active same-company branch, and idempotent retries must retain that scope. Branch and company-level postings are returned with their scope metadata. The migration runner verifies the exact source checksum, refuses partial schema without ledger evidence, and checks all four integrity guards plus the safe backfill. Tests cover the SQLite migration, branch deletion/identity immutability, explicit journal scope, idempotency and report contracts. The updated migration checksum is `1e4af0732bc9ed4fbba1cc04fde2ea43812b6dbf50f1917614522d76d2aeea69`. The migration was **not** applied to staging or production.

The canonical backend also contained duplicated request readers in retail, HR, staff-invitation, governance and provider-operator modules. Those modules buffered the complete body with `request.text()` and only then checked byte length. That defeats the intended memory bound for oversized or chunked requests. Draft [Opoint PR #197](https://github.com/OtyaHQ/OPoint/pull/197) introduces one shared streaming parser that counts actual bytes while reading, cancels oversized bodies before parsing and preserves the tighter 8 KB staff-invitation limit. Draft [PR #196](https://github.com/OtyaHQ/OPoint/pull/196) addresses a separate older `cloudflare-api` path; confirm whether that worker is still a deployed surface before deciding its long-term ownership.

**Release gate:** execute all new tests and Worker type checks in a working CI environment, run the schema migration in isolated staging with synthetic data and branch-scope read-back, then separately authorize any production migration. Branch P&L/trial balance must not be certified until every journal source type is either mapped to a branch or explicitly treated as company-level.

### P1 — Operational and brand evidence is stale

OEnd's production security baseline is dated 23 November 2026 and describes five repositories, while the current organization includes seven relevant repositories. It also includes time-bound production observations and backup tasks that require fresh read-back before reuse. The architecture index is dated 25 November. O's ecosystem priorities were last updated 13 September. OHub's brand rollout status is dated 21 November.

OHub's owner-approved brand guide identifies 41 official assets for Otya, O, Omy and Opoint. Its last recorded rollout status says the new official asset set had not yet been uploaded to the canonical R2 path or publicly hash-verified, and that deployed app, website, OAuth and launcher surfaces remained unverified. This is an older record, not a live R2 inspection.

**Required action:** create one dated operating register with an owner, last-observed timestamp, source, environment and evidence for every critical control. Refresh Workers, domains, bindings, Access policies, secrets references (never values), database migration ledgers, backup/restore, email/push delivery, Firebase mapping, app signing, OAuth branding and GitHub protections. Verify official brand assets byte-for-byte before changing any production reference; retain old assets for rollback.

### P2 — Otya Engine must remain a staged R&D/migration programme

Otya Engine's main README still labels the platform experimental and not a released OS, production engine or security-certified runtime. Draft [PR #28](https://github.com/OtyaHQ/Otya/pull/28) integrates a .ot compiler/runtime path and has passing Rust CI on its draft head. Draft [PR #26](https://github.com/OtyaHQ/Otya/pull/26) is a much larger foundation change and explicitly proposes consolidating OID, OEnd and O into Engine modules over time. It also explicitly says those existing services must not be shut down until replacement parity and rollback are proven.

That is a strategic migration, not a reason to move existing products or production data now. The Engine PR remains draft and describes authenticated application APIs, identity issuer/token verification, provider/secret lifecycle, durable event delivery, operator console, migration/backup/restore and end-to-end Opoint/Omy integration as unfinished.

**Required action:** freeze a written boundary: Engine may provide generic runtime, package, project and management capabilities; OEnd remains the current ecosystem gateway and OID the current identity authority until a capability-by-capability migration is approved. Keep the Engine roadmap milestone-based. Require a reversible migration, compatibility tests, security review, multi-host restore evidence and independent production acceptance before any service is replaced.

## 4. Pull-request coordination and merge sequence

The current open draft counts after the latest implementation wave are: OEnd 10, Opoint 5, OWeb 1, Omy 1 and Otya Engine 12; O and OHub had no open PRs in the inspection. Opoint's five drafts are #192, #195, #196, #197 and #198. These numbers are a snapshot, not a quality score.

| Workstream | Current branch state | Recommended handling |
|---|---|---|
| OID schema readiness | OEnd #446, draft; schema fixture test and OEnd/OID/O checks passed | Identify an isolated OID staging D1 and complete a real migration/API rehearsal; no production migration applied |
| Public and private MCP | OEnd #443, consolidated draft; #444 closed as superseded | One public OID/OAuth connector and a separate internal O-only registry; all flags remain false |
| Shared identity architecture | OEnd #447, draft docs | Use as the approved design reference after product-owner review |
| Corporate homepage refresh | OEnd #448, draft; latest PR checks failed before steps were recorded and logs were unavailable; root cause is unconfirmed | Recheck the single retry, then obtain runner/check annotations or a complete run before treating this as a code failure |
| OWeb auth/BFF | OWeb #5, draft; latest verification run #49734329067 passed, including a 2 MiB Opoint upstream response cap and stream-cancellation regression test | Real OID/Opoint staging E2E and complete customer workspace remain outstanding |
| Omy telemetry consent | Omy #222, draft; now serializes policy updates and persists opt-in before SDK enablement; latest CI jobs still fail before steps/logs | Obtain one complete Flutter dependency, analysis, test and APK run; do not classify the unexplained startup failures as source defects |
| Opoint staging dashboard | Opoint #195, draft; fixes invalid double-quoted GitHub Actions string literals and adds an explicit manual-dispatch/main guard plus contract test | Re-run Verify Opoint and dashboard build when Actions execution is available; verify isolated staging prerequisites before any approved deploy |
| Opoint bounded request parsing | Opoint #197, draft; consolidates body readers in the canonical Worker and enforces stream byte limits before JSON parsing | Run backend Worker tests and type checks; verify all route modules use the shared parser; keep #196 scoped to the separate legacy Worker until its deployment status is confirmed |
| Opoint finance branch scope | Opoint #198, draft; adds explicit BRANCH/COMPANY journal scope, safe historical backfill, branch-aware reports, four integrity guards and migration 0014 checksum gate | Run schema/ledger/report tests; rehearse migration 0014 on isolated staging, then require explicit production migration authorization |
| Opoint legacy API body cap | Opoint #196, draft; adds a request cap to the older cloudflare-api Worker path | Confirm whether that Worker remains deployed/consumed; retain or close only after runtime ownership is verified |
| PostgreSQL adapter | Opoint #192, draft and not mergeable | Keep as isolated contract spike until the adapter and migration strategy are approved |
| Engine foundation | Otya #2/#14/#18/#20/#23/#24/#25/#26/#28 are a dependent draft stack | Preserve dependency order; do not merge later branches independently of their prerequisites |
| Engine customer-owned model | Otya #12, non-draft | Review separately as architecture/decision documentation; it does not make the runtime production-ready |

Avoid mass-merging, rebasing unrelated stacks onto one another or deleting branches to reduce the queue. For each stack, record its exact base SHA, dependencies, test evidence and migration/rollback effect.

## 5. CI and release evidence

The inspected main-branch CI was green for O, Omy and Opoint's principal test/security workflows, and OHub's public-surface check was green. OWeb's latest successful full validation was on its draft authentication/BFF branch. Otya Engine CI passed on the draft .ot integration branch, including Rust quality/tests and minimum supported Rust compatibility.

There were also important exceptions:
- Opoint's latest main push produced failed staging-dashboard workflow run [#49576605068](https://github.com/OtyaHQ/OPoint/actions/runs/49576605068). The workflow-run API returned **zero jobs**, so no prerequisites, dry-run or deploy step is evidenced. The current workflow file is manual-dispatch-only and requires the exact `DEPLOY-STAGING` confirmation plus private OID/Opoint staging Worker checks. The run's reported `push` event does not match that current trigger declaration. Source inspection found an invalid double-quoted string literal in its GitHub Actions job condition; GitHub's expression grammar requires single-quoted string literals. Draft [Opoint PR #195](https://github.com/OtyaHQ/OPoint/pull/195) changes the condition to single quotes, adds an explicit `workflow_dispatch` plus `main` guard, and adds a regression check to the existing Verify Opoint contract suite. Its first PR CI runs also failed before recording steps/logs, so this fix is not yet CI-validated. The separate Opoint main workflows on the same commit (backend, Verify Opoint, CodeQL, security baseline and dependency audit: runs 49576609811, 49576609821, 49576609828, 49576609648 and 49576609622) passed.
- OEnd homepage-refresh PR #448 latest head `8ec59af8b741a58699f9ab0efa6b111539bd6f87` produced run [49608353753](https://github.com/OtyaHQ/OEnd/actions/runs/49608353753). The validation job failed in roughly two seconds; the Jobs API returned no recorded steps and downloadable logs returned `BlobNotFound`. Related Python/security checks also failed immediately with no recorded steps. Production authorization and deployment jobs were skipped. A single retry produced the same result: the validation job again failed with no recorded steps (job 153184748184), and the log download again returned `BlobNotFound`. No source-level failure is established.
- OEnd ecosystem-audit PR #449's Security run [49610467397](https://github.com/OtyaHQ/OEnd/actions/runs/49610467397) similarly failed CodeQL and the security baseline before step details or downloadable logs were available. A single retry produced the same pre-step failure: the security baseline and CodeQL jobs (153184757531 and 153184758014) recorded no steps, and log downloads again returned `BlobNotFound`. Do not classify either workflow as a code failure or a pass until complete evidence is available.
- OEnd #443 is the single consolidated MCP draft; all public OAuth and private internal feature flags remain disabled and no production deployment occurred.
- Omy #222's three PR workflows (runs 49609279211, 49609279172 and 49609279164) failed within seconds. Job-step lookups returned empty lists and log downloads returned `BlobNotFound`; the earlier retries produced the same result. Flutter analysis, tests and APK build remain unverified. Do not classify this as a source-code failure without diagnostic evidence.
- Across OEnd, Omy and Opoint, the observed pattern is a **pre-step Actions execution failure** on unrelated workflows/repositories. Opoint PR #195's checks (runs 49727615902, 49727615943, 49727615870, 49727615829 and 49727615960), PR #198's CI runs (49733384459, 49733384416, 49733384344, 49733384424, 49733384433 and 49733384471), and Omy #222's latest three runs (49732869350, 49732869324 and 49732869311) failed without recorded steps; job log downloads returned `BlobNotFound`. PR #198's migration checksum `1e4af0732bc9ed4fbba1cc04fde2ea43812b6dbf50f1917614522d76d2aeea69` matches its pinned migration ledger and runner checksum, but CI has not run the tests. Runner/account/billing administration and useful check annotations were not available in this inspection. A controlled retry of the OEnd homepage validation and audit-security runs reproduced the same empty-step/missing-log result. Treat CI as blocked/unknown, not green; do not infer billing exhaustion or a code regression.
- OWeb #5's updated verification run [49734329067](https://github.com/OtyaHQ/OWeb/actions/runs/49734329067) passed its static/configuration and bounded-response contract tests, Worker bundle validation and Wrangler dry-run. These are still mock service-binding tests, not a successful real OID/Opoint integration or staging release.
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
