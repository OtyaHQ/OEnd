# Otya Ecosystem — Collaborator Handoff

**Prepared:** 23 November 2026  
**Canonical home:** OtyaHQ/OEnd, internal documentation  
**Status:** Working handoff; verify live repository, Cloudflare account and deployment state before acting.

This document consolidates the project context available in the shared Otya Ecosystem project conversations and the current repository's canonical README. It is intended to onboard collaborators and preserve decisions across conversations. It is not a claim that every historical chat or every production system has been exhaustively inspected. Where a fact is uncertain or a task remains incomplete, that is stated explicitly.

## 1. Mission and operating expectations

Build the Otya ecosystem as a coherent, production-oriented technology platform: dynamic, automated, secure, fast, maintainable, well-organized and cost-conscious.

The owner wants real implementations and end-to-end workflows, not cosmetic prototypes, duplicated test systems or repeated planning without delivery. Existing test data and test environments must not be mistaken for live customer activity. At the same time, production changes must be verified, reversible and safe.

Core goals:

- Reduce unnecessary public APIs, public Worker URLs, duplicate services and external-provider dependencies.
- Keep only the public entry points that customers, partners and verified provider callbacks genuinely require.
- Prefer private Worker-to-Worker communication and internal processing.
- Use Cloudflare as the primary runtime/platform where it is technically appropriate.
- Build a unified owner/admin control environment with the private AI coordinator called **O** (also referred to conversationally as Leo).
- Preserve clear product boundaries, data ownership and least-privilege security.
- Review every feature on every branch, retain valuable work, resolve duplication/conflicts, consolidate approved changes into each repository's `main`, and only then remove obsolete branches. Never delete unreviewed work merely to make the branch list clean.

## 2. Canonical names and product boundaries

Use these canonical names; do not invent replacements or casually rename deployed resources:

- **Otya** — umbrella ecosystem brand.
- **Otya OS** — unified platform and shared experience.
- **OEnd / Otya End** — shared backend, service integration and infrastructure layer.
- **OID** — shared identity service hosted by OEnd; account identity, email verification/OTP and authenticator MFA. Telegram is a notification channel only, never an identity or OTP provider.
- **O** — private owner-facing AI coordinator/intelligence workspace. In conversation the owner has called the assistant/AI “Leo”; preserve the code/product identity **O** unless the owner explicitly approves a naming change.
- **Opoint** — retail and business operations, including inventory and mobile-money agency workflows. Its financial ledgers and operational data remain isolated in its own data store. OEnd's README identifies the physical shop brand/location as Mbirizi, Uganda.
- **Omy Play** — local-first music and video application. Core playback must remain functional without the backend.
- **OHub** — public developer and partner documentation surface. It must not contain private operations, credentials, internal infrastructure inventories or owner-only AI tools.

The five currently accessible GitHub repositories confirmed on 23 November 2026 are:

1. `OtyaHQ/OEnd`
2. `OtyaHQ/O`
3. `OtyaHQ/OPoint`
4. `OtyaHQ/Omy_Play`
5. `OtyaHQ/OHub`

**OID is not a separate repository in the current GitHub inventory.** It is the identity service/Worker named `oid`, hosted within the Otya backend architecture. All five listed repositories report `main` as their default branch.

## 3. Existing architecture and source-of-truth rules

The current OEnd README describes these runtime responsibilities:

| Runtime | Responsibility |
|---|---|
| `oid` | OID identity, account security and Resend transport |
| `oend` | Shared APIs, product gateways, notifications and integrations |
| `o` | Private owner assistant, scheduled operations and AI workflows |
| `opoint` | Opoint retail, inventory and agency operations, isolated from shared account data |

These are distinct responsibilities, not automatically duplicate backends.

Source-of-truth boundaries:

- **GitHub** is the source of truth for code and review.
- **Cloudflare** is the runtime and data platform.
- **OID** is the shared identity authority.
- Each product owns its business data and product-specific authorization.
- **OHub** is public documentation only.
- Existing Resend integration currently provides shared transactional email. Do not remove it until a replacement is tested and production-ready.
- Financial-provider integrations remain disabled until contracts, credential custody, callback verification, reconciliation and applicable compliance requirements are approved.

Do not create another Worker, database or public API for a capability already owned by an existing service unless there is a documented isolation, scaling, reliability or security reason.

## 4. Cloudflare-first target architecture

The owner wants to use more Cloudflare capabilities and reduce unnecessary vendors. Evaluate and adopt capabilities based on real requirements, account plan, product maturity and operational cost—not simply because a service exists.

Preferred building blocks:

- **Workers:** backend services and edge application logic.
- **Service Bindings:** private Worker-to-Worker calls; prefer these over public internal URLs.
- **D1:** relational business records and transactional data where suitable.
- **Durable Objects:** strongly coordinated state, real-time sessions, locks, coordination and approval/session state. Do not use them as a blanket replacement for relational databases.
- **KV:** caching and suitable configuration/lookup workloads; do not treat it as a transactional source of truth.
- **R2:** object/file/media storage and appropriate backup artifacts.
- **Queues:** asynchronous event and background processing.
- **Workflows:** durable multi-step jobs, retries, waits and approval stages.
- **Workers AI / AI Gateway / Agents SDK:** evaluate for inference, model routing, observability and persistent agent behavior; preserve provider/model fallback where needed.
- **Cloudflare Access:** protect owner/admin/control-plane applications and sensitive operations.
- **WAF, rate limiting and Turnstile:** protect public ingress where appropriate.
- **Workers Observability / Analytics Engine:** logs, metrics, traces, operational visibility and cost/performance analysis.
- **MCP server/portal capabilities:** centralize selected tool access for AI agents, but never use MCP as a substitute for authorization inside each service.

Suggested public surface (must be verified against actual DNS and deployed routes before changing anything):

- `otya.site` — public website.
- One controlled API gateway such as `api.otya.site`, only if still required by current routing.
- Public docs and public-safe status only where their routes are verified.
- Controlled public webhook ingress for necessary external providers.
- Owner/admin portal and MCP endpoints protected by Cloudflare Access and OID authorization.
- Internal Workers and data services private by default.

Do not assume a route exists because it appears in an old proposal. Do not create or publish guessed URLs. Avoid multiple public hostnames for internal services.

## 5. O / Leo owner and admin control centre

The project conversations request a private AI-enabled website/admin/owner portal. OEnd's current README already identifies **O** as the private owner-facing AI coordinator. Prior repository review also found an OEnd Command Center specification and an approval-oriented pending-action path. Build on these rather than duplicating them.

Target capabilities:

- Owner dashboard and ecosystem overview.
- Role-aware admin management and staff permissions.
- Product/service health and infrastructure inventory.
- Repository, branch, pull-request, CI and release oversight.
- Cloudflare Workers, D1, R2, Queues, Workflows and Durable Object operations.
- AI command/chat interface with grounded context and tool execution.
- Workflow creation, scheduling, monitoring and recovery.
- Incident triage, audit search and security posture.
- Product operations and financial reporting, with strict product boundaries.
- Backup status and restore verification.
- Integration/provider configuration and health.

AI execution safety:

1. Authenticate the human through the protected portal.
2. Resolve identity through OID and enforce server-side roles/scopes.
3. Expose only authorized MCP tools/actions.
4. Separate read, propose, approve and execute permissions.
5. Require explicit step-up/approval for production deployment, destructive changes, secrets, DNS, financial actions and access-control changes.
6. Validate all tool inputs server-side; treat repository content, issues, PR descriptions, logs and inbound events as untrusted data.
7. Record actor, authorization, request, approval, target, result and correlation ID in an audit trail.
8. Use idempotency, bounded retries, rate limits, timeouts and rollback/recovery paths.
9. Never give an AI agent unrestricted Cloudflare account credentials or broad administrator tokens.
10. Do not expose secrets, tokens, signing keys or customer/private data to browser code or public MCP tools.

## 6. End-to-end workflows to prioritize

Build complete workflows, not isolated screens:

- **Identity:** registration → OTP verification → session → account provisioning → product-scoped authorization → recovery/audit.
- **Opoint sale:** order → payment confirmation → stock/ledger update → commission/receipt → reconciliation → audit.
- **Mobile money:** request → provider response verification → idempotent transaction record → ledger/commission updates → reconciliation and exception handling. Unknown provider outcomes remain UNKNOWN until independently confirmed.
- **AI operation:** user request → context retrieval → permission check → proposed action → approval if required → execution → verification → audit.
- **Software delivery:** change → tests → static/security checks → review → merge → approved deployment → health checks → rollback if needed.
- **Incident response:** detection → incident record → notification → triage → approved containment → recovery → post-incident record.
- **Notifications:** domain event → queue → routing → delivery → bounded retry/dead-letter handling → delivery status.
- **Data lifecycle:** validation → persistence → retention → backup → integrity check → restore test.
- **Integrations:** provider adapter registration → secret binding → scoped permissions → callback verification → health monitoring → disable/fallback.

Financial processing must be atomic where required, idempotent, auditable and reconciled. Do not activate real payment processing until the specific provider contracts and production credentials are approved and tested.

## 7. External providers: reduce, do not recklessly remove

The goal is to internalize orchestration, storage, identity, automation and monitoring where Cloudflare can reliably provide them. External networks remain necessary where the service itself is external.

Keep or evaluate:

- Resend: current transactional email provider; evaluate Cloudflare Email Service only after delivery, inbound/outbound requirements, authentication, reputation, beta status and reliability are proven.
- Payment/mobile-money providers: retain as adapters because they connect to external financial networks.
- Social media platforms: retain external integrations where required.
- AI model providers: use a provider abstraction and fallback; do not assume a Cloudflare-hosted model can replace every model or task.
- Other vendors: inventory usage, cost, data exposure, reliability and replacement feasibility before removing.

Do not embed vendor-specific logic throughout product code. Use a small adapter/connector layer, consistent contracts, secret isolation and health checks.

## 8. Brand and communication decisions

- The owner supplied and approved an original Otya logo and explicitly requested exact use of that artwork, not an AI-redrawn substitute or an altered version.
- Treat the owner-supplied original artwork as canonical. Do not replace it, recreate it, alter proportions/colors or delete existing brand assets without checking the approved source and confirming the intended asset update.
- The owner prefers concise, direct progress reports and wants work continued through completion rather than repeatedly asking whether to proceed.
- Preserve canonical product names above. The owner has emphasized that names such as O, OID, OEnd, Omy and related names are intentional and should not be casually changed.
- Domain decisions in older conversations included discussion of `.site`; the current OHub/OEnd README identifies `otya.site` as the official ecosystem domain. Verify actual DNS and registrar state before any domain change.
- The owner wants the entire ecosystem upgraded, not only Opoint or one product.

## 9. Repository consolidation and branch-retirement policy

The owner explicitly requested that every useful branch feature be reviewed, consolidated into `main`, and all branches other than `main` deleted after the work is complete.

Required procedure for each of the five repositories:

1. Snapshot current default branch SHA, branch list, tags, open PRs, workflows and deployment configuration.
2. For every non-main branch, inspect commit ancestry and full diff against the correct base; identify stacked dependencies and overlapping implementations.
3. Classify each change: useful/unique, already merged, duplicate, obsolete, unsafe, incomplete or blocked.
4. Preserve useful functionality. Resolve conflicts intentionally; do not merge branch heads blindly or overwrite newer implementations.
5. Run repository-specific build, tests, lint, type checks, migrations validation, dependency/security scans and relevant integration tests.
6. Review secret exposure, permissions, public routes, schema changes, compatibility and rollback.
7. Merge only when required checks and reviews pass and dependencies are satisfied.
8. Confirm the final `main` contains the intended feature and all expected checks pass.
9. Verify tags/releases and any deployment references before branch deletion.
10. Delete obsolete non-main branches only after their changes are accounted for and no PR, release or deployment depends on them.
11. Keep `main` and important release tags. Do not delete tags or repositories as part of branch cleanup.
12. Report any branch that cannot safely be merged or deleted and why.

A merged commit is not proof of a production deployment. A green CI build is not proof of live runtime health. Production deployment and destructive operations must follow the repository's approval gates and a reviewed recovery plan.

## 10. Previous audit notes and uncertainty

Prior conversation reports stated that the repositories had many branches and open PRs, particularly in OEnd and OPoint, with overlapping identity, domain/Worker cutover, dashboard and portability work. They also reported security/CI concerns, including an OEnd security baseline issue and missing automated validation in some repositories.

Those counts and statuses were snapshots from earlier tool calls, not guaranteed current facts. Re-fetch the live state before making decisions. Earlier messages also mentioned example PR numbers and branch counts; do not rely on them without checking the current GitHub API.

A previous audit found that OEnd's README described private service communication and approval-gated production workflows. It also noted that some architecture and route documentation was already in `main`. Treat existing code/docs as the first implementation source; do not duplicate.

## 11. Current verified access snapshot (23 November 2026)

**GitHub**

- The live account listing returned five repositories: `Omy_Play`, `OEnd`, `OHub`, `O`, and `OPoint`; all five use `main` as their default branch.
- After the 23 November safe-pruning runs, live branch lists contained 5 branches in Omy_Play, 33 in OEnd, 4 in OHub, 8 in O, and 19 in OPoint (69 total including each repository's `main`; 64 non-main branches). Cleanup deleted only branches proven integrated or redundant; the remaining non-main branches retain unique or unmerged work and still require review.
- GitHub's branch-list `protected` field reports `main` protected in Omy_Play and OEnd, but not in OHub, O or OPoint. The connected integration cannot read the detailed protection endpoint (GitHub returns 403), so verify required checks, reviews, force-push restrictions and deletion rules using an owner-level GitHub session before declaring branch protection complete.
- There are 14 open PRs: Omy_Play #201 and draft #179; OEnd #303 and #275 (non-draft), plus nine drafts (#301, #300, #295, #291, #281, #280, #279, #278 and #277); OPoint #166 (draft). Review and merge only after resolving conflicts and checking tests/security. Do not merge these blindly.
- OID is not a standalone repository in the live listing; it is deployed as the `oid` Worker.

**Cloudflare production inventory**

- The `otya.site` zone is active. Its apex, `www`, `docs`, `status`, `space` and `api` custom hostnames are attached to `oend` in production. The `api.otya.site/omy-play*` compatibility route and OEnd `OMY_API` service binding both target the canonical private `omy` Worker; final live production smoke checks passed in run #45177381888. The former `omy-play` script was the pre-rename Worker for the same product, not a rollback runtime, and was deleted on 23 November 2026 after confirming it had no incoming bindings, routes, domains, queues, schedules or Workflow references.
- The verified Cloudflare Worker inventory after the Omy rename and duplicate-script retirement contains six Workers: `o`, `obackup`, `oend`, `oid`, `omy` and `opoint`. The Omy target `omy` uses `omy-prod-db`, `omy-prod-assets`, OID service binding and the Workers-scoped `OMY_FCM_TOKEN_ENCRYPTION_KEY`. The old `otya-d1-backup` Worker and Workflow were retired on 23 November 2026 after OBackup's first successful eight-database capture and R2 verification.
- Four orphaned legacy queues (`otya-push`, `otya-push-dlq`, `otya-next-jobs`, `otya-next-jobs-dlq`) were removed only after zero backlog and no-consumer checks. Six queues remain: `oend-push`, `oend-push-dlq`, `o-jobs`, `o-jobs-dlq`, `otya-release-events` and `otya-release-events-dlq`.
- Eight D1 databases remain. The new `omy-prod-db` (UUID `d12834f7-eb22-4e25-99b7-c7c6ef03b342`) was created and populated from a read-only copy of all 13 tables, with all table row sets compared. The original `omy-play-prod-db` remains intact as a legacy source-data archive and is still included in the OBackup target allowlist; it is not paired with an active or rollback Worker, and its data was not deleted.
- Canonical target data ownership is `o-prod-db` for O, `otya-end-db` for OEnd, `otya-id-db` for OID, `omy-prod-db` for Omy and `opoint-prod-db` for Opoint. OBackup `obackup` binds all eight production/legacy D1 databases and three private R2 destinations. Its first 8/8 Workflow run completed on 23 November 2026 with R2 read-after-write and SHA-256 manifest checks. The capture mode is Cloudflare Time Travel bookmarks, not SQL archives; all manifests are `restoreCertified: false` and the seven-day Free-plan retention remains in force.
- Legacy Workers `otya-auth`, `otya-core` and `otya-next` have been retired. Their deployed bundles and configuration manifests are archived in private R2 with checksum/read-back verification. Both legacy D1 databases (`otya-store-db`, `otya-auth-db`) remain and must stay in backup coverage until row-level reconciliation and an isolated restore rehearsal are complete.
- OBackup completed eight first-run bookmark manifests on 23 November 2026; each manifest passed R2 read-after-write and SHA-256 verification. They are not SQL dumps, do not extend the seven-day Free-plan retention and are all marked `restoreCertified: false`. A disposable restore rehearsal and the first scheduled daily dispatch remain outstanding before declaring recovery fully operational.

**Deployment and email**

- OEnd's 22 November `main` deployment workflow passed validation but skipped its production authorization and deployment jobs. The same run's backup workflow passed safeguard validation but skipped database export and backup uploads. These runs do not prove a new production deployment or a completed backup.
- The current production Workers still have active deployed versions, but their deployment timestamps do not prove that the newest repository commits are running.
- The Resend domain `otya.site` is verified with sending enabled. Its webhook to `https://otya.site/webhooks/` is enabled, and the 20 most recent events returned successful delivery statuses.
- Cloudflare account settings showed two-factor enforcement enabled.
- DMARC currently uses `p=none`; it is monitoring-only. Do not switch to quarantine/reject until all legitimate senders and aligned SPF/DKIM paths have been inventoried and tested.

This snapshot is read-only evidence from the connected account APIs. It is not a penetration test, restore test, complete source-code review or proof of end-to-end customer readiness.

## 12. Collaborator onboarding checklist

Before coding:

- Read this handoff and the repository README.
- Read the repository's SECURITY.md, engineering standards, architecture/service blueprint, AI operating model and product-specific docs.
- Confirm which repositories and Cloudflare accounts/environments you are authorized to access.
- Inspect live branches, PRs, workflow results and current `main` SHA.
- Identify the actual deployed Workers, bindings, databases, domains and environment names; do not infer them from documentation alone.
- Never request or paste credentials in chat or commit them to Git.
- Record findings in issues/PRs and update this handoff when a decision changes.

Before changing production:

- Explain the impact and recovery path.
- Use least-privilege credentials and environment-specific secrets.
- Run tests and security checks.
- Obtain the required owner approval.
- Verify deployment and runtime health after the change.
- Update operational documentation and audit records.

## 13. Definition of done

The ecosystem is not complete until:

- All five repositories have a documented, healthy `main`.
- Every useful branch change is merged or explicitly documented as blocked/rejected with rationale.
- Obsolete non-main branches are deleted only after successful review and integration.
- Product boundaries and data isolation are preserved.
- Public routes are minimized and inventoried; internal calls use private bindings where suitable.
- Owner/admin interfaces and MCP operations are authenticated, authorized and audited.
- End-to-end workflows work under success, retry, duplicate, timeout and failure conditions.
- Secrets are isolated; security scans and access reviews pass.
- Backups are verified through restore tests.
- Production deployment and runtime health are independently verified.
- No one claims completion based solely on a plan, PR merge or CI build.

---

**Maintainer note:** Keep this document current. Add dated decision records for changes in architecture, names, providers, security policy, domain strategy or production status. Never add credentials, private keys, customer records or sensitive personal information here.


## 14. Live update — 23 November 2026

- OEnd PR #362 (Tailwind Merge 3.7.1) was merged after its required CI, CodeQL, security baseline and dependency-review checks passed.
- The guarded branch-cleanup workflow was triggered across all five repositories. It removes only branches whose current commits are already in `main`, whose exact heads are in merged PRs, or whose content tree matches `main`; it skips protected branches and branches used by open PRs. The cleanup did not consolidate unique, diverged development work. Re-check branch counts and review the remaining work before any further deletion.
- The OBackup Worker and Workflow are live; the first eight capture instances completed and the legacy `otya-d1-backup` Worker/Workflow were removed. No D1 database or R2 bucket was deleted.
- OEnd production run #45171147780 (https://github.com/OtyaHQ/OEnd/actions/runs/45171147780) completed successfully on 23 November 2026: OBackup, Omy, O, OEnd and final O binding deployment jobs passed, followed by the live public smoke suite. The `api.otya.site/omy-play*` route and OEnd `OMY_API` binding target `omy`; main website, docs, status, downloads, Omy health/latest aliases and Turnstile returned expected responses, while unauthenticated identity/Opoint endpoints and unsigned webhook probes were rejected as expected. The pre-rename `omy-play` Worker has been deleted; the `/omy-play` route is only the product API prefix and still targets `omy`. The legacy D1/R2 source archives remain in OBackup coverage, separate from the six-Worker runtime.
- The OEnd deploy verifier no longer requires zone-level Workers Routes read permission. It verifies OEnd hostname attachments and the private OMY_API binding; the final production smoke suite verifies the public Omy compatibility aliases without widening the account-scoped deploy token.
- The OEnd production workflow uses read-only verification for existing canonical Worker Domains; the earlier HTTP 403 came from a prior workflow version attempting to PUT existing hostname attachments. The historical Omy staging smoke workflow targeted an obsolete `workers.dev` URL that returned 404; the current repository workflow set no longer includes that obsolete workflow file.


## 15. Verified production and repository update — 23 November 2026

### Production facts

- The current canonical Cloudflare Worker set is `o`, `obackup`, `oend`, `oid`, `omy` and `opoint`. The old `omy-play` Worker is gone because it was renamed to `omy`; this was not a rollback. Keep the `Omy_Play` GitHub repository as product source unless a separately reviewed repository consolidation plan says otherwise.
- The OEnd production release and its follow-up cleanup release both completed all deployment jobs and live smoke tests. The follow-up smoke check verifies `https://otya.site/api/auth/telegram/status` returns HTTP 410.
- OID has no Telegram Login or Mini App authentication bindings/secrets, including stale dashboard variables. OEnd retains its Telegram bot and webhook secrets for outbound notifications, announcements, public posts, product/release updates and events. Never use Telegram for sign-in, account linking, OTP, MFA, recovery, owner-device confirmation or session creation.
- `otya.site` now has a custom WAF baseline and a single Free-plan edge rate-limit rule for identity, owner/admin and AI chat paths. The existing `petersmartlink.com` security rules stay in place while it remains a compatibility domain.
- O's owner trusted-device enrollment now performs email OTP → TOTP/recovery code → device-bound grant. Its source PR is merged, and Flutter analysis, tests and Android debug APK output verification passed. This does not constitute a signed production APK or store publication.

### Repository changes merged

- O app PR #39: authenticator/recovery step added to trusted-device enrollment; Telegram removed from the owner enrollment path.
- OHub PR #27: public policy now defines Telegram as outbound communications only and explicitly prohibits sign-in, account linking and OTP use.
- Opoint PR #167: identity and financial-security docs prohibit Telegram account linking, identity and transaction OTP use.
- OHub PR #26 was closed as superseded by the updated main policy. Unique non-documentation work in other open branches must still be reviewed rather than bulk-deleted.

### Recovery posture and outstanding gates

- OBackup's eight first-run captures completed. They are D1 Time Travel bookmarks stored as private R2 manifests with read-after-write and SHA-256 verification. They are not SQL archives, do not extend the seven-day Free-plan retention and remain `restoreCertified: false`.
- O's live hourly Cron and its `OBACKUP_WORKFLOW` binding to the private `obackup` Workflow are verified. The dispatcher should create eight deterministic bookmark captures at 04:00 UTC each day. Verify the first scheduled set on 24 November 2026; do not claim recurring automation proven before that check.
- A full SQL export workflow exists but requires account-wide D1 Write permission. No such token was created, and the GitHub export workflow has not produced a SQL archive. Do not place a broad D1 token in GitHub or create it without owner approval.
- A disposable restore rehearsal, durable portable SQL archive decision, signed Android release, physical-device acceptance, real FCM delivery verification, Resend signed-webhook delivery, Telegram public-channel end-to-end verification, Omy toolchain upgrade and performance measurements remain open.
- Keep legacy D1 databases and their R2 archives until row-level reconciliation, retention review and a successful isolated restore rehearsal are complete. Do not delete branches containing unique feature work just to reduce branch count; merge reviewed changes first.


## 16. Repository integration follow-up — 23 November 2026

- The OID admin MFA allowlist now also requires a verified primary email before email OTP and TOTP/recovery step-up. The guarded full-runtime rollout deployed all six Workers, and every deployment job plus the final live smoke job succeeded. The parent workflow was later marked cancelled by a following main-branch push while the old `cancel-in-progress: true` setting was active; a regression fix now changes this to `false` so new runs queue rather than interrupt an in-flight release. The updated cross-project validation passed on 23 November 2026 (run `45218773163`); production jobs were correctly skipped in that validation-only run.
- Merged O app #39, OHub #27 and Opoint #167; closed superseded OEnd #368, #369, #280 and #295, OHub #26 and incompatible Omy Play #201.
- Keep OEnd #275 draft: verified primary-email change is useful, but its current three-factor process uses Telegram OTP. Extract to email OTP on current and new addresses, with TOTP/recovery for privileged changes; do not merge its Telegram provider or link-proof code.
- Keep OEnd #301 draft: it is based on closed unmerged #299 and Cloudflare has no live otya-id-staging Worker/database/KV under the configured IDs. Rebase to main and provision isolated staging resources before use.
- Keep #303, #300, #277, #281, #279 and #278 as draft/feature-review work; preserve the unique diffs. Opoint #166 and Omy Play #179 are also preserved.
- Omy Play #201 Gradle 9.9.2 wrapper-only bump closed because Android builds fail with the current Flutter plugin; do not merge without coordinated Flutter/AGP/Kotlin migration.
- PR refs were not physically deleted. Branch deletion is not available in the connected GitHub action surface; future deletion requires comparison of unique commits and confirmed backups.

