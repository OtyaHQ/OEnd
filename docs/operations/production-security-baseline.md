# Otya production security baseline

Assessment date: 23 November 2026

This is an operational evidence register, not a certification or a claim that every product feature is production-ready. It distinguishes repository checks, live Cloudflare configuration, provider delivery evidence and real-device acceptance. Refresh it when new evidence is available; do not carry forward stale deployment or policy claims.

## 1. Cloudflare — observed production state

### Account and zones
- The connected Cloudflare account is the Otya account.
- The `otya.site` and `petersmartlink.com` zones are active.
- The live Otya Cloudflare account reports `settings.enforce_twofactor = true`; account-wide two-factor enforcement is enabled. Keep this requirement enabled and recovery codes securely available. The Workers billing plan was not verified in this audit.

### Access and public/private surfaces
- Two Cloudflare Access applications are currently configured: owner administration at `space.otya.site/admin*` and company provisioning at `api.otya.site/v1/opoint/companies*`. A live policy read-back confirmed each application has one Allow policy with a single email include and no exclude or require rules; there is no Access application on the public `/apps` path.
- The public website and product directory remain public. Do not put public routes such as `otya.site/apps*` behind an owner-only Access policy.
- OEnd PR #371 records that the two owner-only policies were updated and read back. Recheck their include/exclude rules before a major release.
- Opoint staff login is product-authenticated. Active company membership, branch scope and server-side role checks—not owner-only Cloudflare Access—must decide staff access.

### Workers and service boundaries
The live account currently contains six canonical Workers:

| Worker | Responsibility / boundary |
| --- | --- |
| `o` | Private owner application and owner-AI runtime |
| `obackup` | Dedicated backup workflow and cross-database backup access |
| `oend` | Shared public web/backend and service integration layer |
| `oid` | Shared identity and authentication |
| `omy` | Omy Play product API |
| `opoint` | Opoint business and financial API |

- The former `omy-play` Worker is absent from the live Worker list. `omy` is the canonical deployed Worker; this was a rename, not a rollback. The `Omy_Play` repository remains the media-product source repository.
- The inspected service bindings preserve product separation: Omy and Opoint call OID; OEnd connects to OID and product services; the owner Worker calls OEnd/OID and the backup workflow. The backup Worker has the D1 and R2 access required for its dedicated recovery role.
- Do not reduce the Worker count merely to reach a target of three or four. Merging identity, owner-AI, Omy, Opoint or backup into a shared runtime would widen privileges and weaken product/recovery boundaries. Revisit only with a reviewed dependency graph, per-binding least-privilege design, migration plan and rollback evidence.
- Runtime bindings include secret and Secrets Store references. Never copy secret values into this document, GitHub, build logs or public examples.

### Edge controls and routing
- The current ecosystem readiness register records the managed Cloudflare Free WAF baseline and custom threat-score handling on `otya.site`.
- It records one edge rate-limit rule covering identity, owner/admin and AI-chat paths at 20 requests per 10 seconds per source IP/colo. Public content, Opoint business-operation paths and Omy download paths are outside that rule.
- `petersmartlink.com` remains a compatibility zone. Do not remove it until supported app versions, OAuth callbacks, email paths, downloads and existing sessions are verified on the canonical domain.
- The live Worker-domain inventory maps the public `otya.site`, `www`, `api`, `docs`, `status` and `space` hostnames to OEnd. Keep the owner-only Access policy limited to the intended internal paths.

### Backups and recovery
- The dedicated backup Worker has eight D1 bindings: five current product databases and three legacy databases, plus private R2 destinations.
- The current backup implementation stores D1 Time Travel bookmark metadata and verified manifests, not portable SQL dumps. The current manifests are not restore-certified.
- The readiness register records eight manually executed backup instances with successful R2 read-after-write and SHA-256 checks. This proves manifest storage/integrity, not database restoration.
- The account's native D1 Time Travel retention is recorded as seven days. The first scheduled eight-instance run is due on 24 November 2026 and must be checked for all instance IDs and successful completion.
- A portable SQL archive, isolated restore rehearsal and recovery certification remain open. Do not delete legacy databases or their backups until reconciliation, retention review and restore evidence are complete.
- Never run a production D1 restore from an unattended schedule. Use the recovery runbook's explicit operator decision gate.

## 2. GitHub — current repository and integration state

The connected GitHub account currently exposes five OtyaHQ repositories. All five are public and use `main` as the default branch:

- `Omy_Play` — Omy Play media product source.
- `OEnd` — shared backend and integration layer.
- `OHub` — public developer and partner documentation.
- `O` — private owner application.
- `OPoint` — internal company operations application.

### Repository controls
- Live ruleset reads show `Omy_Play` and `OEnd` have active default-branch rulesets, but each currently contains only `deletion` and `non_fast_forward` rules. These settings block branch deletion and force-push; they do **not** require pull requests, reviews or status checks before changes reach `main`.
- `OHub`, `O` and `OPoint` have no active repository rulesets, and their `main` branches are reported as unprotected.
- The connected GitHub integration can read rulesets but cannot administer them; branch-protection reads return HTTP 403 and the available connector does not expose ruleset-write operations. An organization/repository administrator must configure the rulesets in GitHub Settings or reconnect a GitHub integration with the required administration permission.
- Required next settings: require pull requests for `main`; require the repository's successful CI/security checks; require resolved conversations; block force-push and deletion; restrict bypass to a documented break-glass administrator. Do not require an independent approval until a second authorized maintainer exists, because the current owner cannot approve their own PR.
- Require pull requests, required checks, resolved conversations, force-push/deletion restrictions and least-privilege workflow permissions on every production repository. Protect workflows, Wrangler configuration, migrations, identity/authentication and financial-provider adapters.
- Do not make the application repositories private while the owner is intentionally using the public-repository workflow allowance during the build phase. Revisit visibility after the build and workflow strategy are complete.
- OHub should remain the public developer/partner hub. The special organization `.github` repository is a separate GitHub feature for organization profile/community health files and reusable public workflows; do not turn OHub into that repository or move private operational controls into OHub.

### Open integration work observed on 23 November 2026
- OEnd PR #371 aligning owner email and Access boundaries was squash-merged to main on 23 November after the CodeQL retry and all three Security jobs passed. The pull-request deployment run validated source but skipped production deployment. The subsequent main-push validation/release workflow completed successfully; explicit production-deploy authorization and all deploy jobs were skipped because the merge did not include a deploy marker. No production Worker deployment occurred from this merge.
- OEnd PR #291 is a draft Tailwind CSS 4 upgrade. Treat it as a major-version migration and do not merge without a reviewed UI migration and full current-main validation.
- Omy Play PR #179 is a draft Android toolchain/action-pinning change. Its branch is 32 commits ahead and 87 commits behind current `main`; reconcile its unique Android/release improvements against the current product identity and release workflow before considering a merge.
- Opoint PR #166 is a draft workforce workspace. Its branch is 13 commits ahead and 15 commits behind current `main`; rebuild/rebase the feature on current main and preserve the latest financial, branch and ledger safeguards. It is not a production cutover.
- O and OHub currently have no open pull requests.
- Numerous feature/operations branches remain. Preserve unique commits and review each branch before closing or deleting it. Do not bulk-delete branches or merge stale snapshots simply to reduce branch count.

## 3. Identity, messaging and notifications

- OID owns shared identity. Telegram is not a sign-in, account-linking, recovery or OTP channel.
- The OID live Worker binding inventory contains no Telegram bot token or Telegram webhook secret. OEnd retains Telegram credentials in secret storage for outbound announcements, posts, product/release updates and event notices.
- OHub and Opoint documentation state the Telegram communications-only boundary. The latest readiness record reports the retired Telegram-auth endpoint returned HTTP 410; re-run the production smoke check after identity or routing changes.
- FCM delivery, device-token lifecycle and foreground/background/terminated mobile behavior still require separate real-device acceptance. A queue record or CI pass is not proof of device delivery.

## 4. Resend — observed delivery state

- `otya.site` is verified in `us-east-1`; sending is enabled and receiving is disabled.
- `petersmartlink.com` is verified in `us-east-1`; sending and receiving are enabled.
- One Resend webhook is enabled at the Otya endpoint for sent, delivered, delayed, complained, bounced, failed and suppressed events.
- The latest 20 inspected webhook events all reported successful delivery. The newest inspected delivery attempt returned HTTP 200 with an `ok: true` response and no duplicate indication.
- The production OEnd route requires the Svix ID, timestamp and signature headers; caps the body at 256 KiB; verifies HMAC-SHA256 with a five-minute timestamp tolerance; and claims supported events using the unique Svix ID before acknowledging them. The current route uses OEnd-side verification (`RESEND_WEBHOOK_VIA_OID=false`); keep that mode until any OID-forwarding cutover has its own signed end-to-end test.
- The inspected 20 successful deliveries and HTTP 200 response are consistent with signed requests passing the verifier. Preserve regression tests for missing, invalid and stale signatures, duplicate event IDs, secret-lookup failure and persistence failure.
- Keep API keys and webhook signing secrets out of source and logs. Use the minimum required key scope and update the runtime secret before rotating a key.

## 5. Opoint financial and provider safety

- Opoint is an internal Otya company application, not a public multi-tenant SaaS product.
- Keep provider/payment execution disabled until provider contracts, merchant/agent approvals, credentials, sandbox scenarios, webhook verification, transaction-status enquiry, idempotency, reversals and reconciliation are accepted.
- Keep retail cash, mobile-money/provider float, commissions and customer collections separate. Use integer minor/whole currency units as defined by the accounting model and balanced, immutable journal entries.
- A timeout or notification is not proof of settlement. Preserve PENDING/UNKNOWN until a trusted provider status or callback resolves the transaction.
- Never route mobile-money PINs or transaction OTPs through Telegram or ordinary notification channels.

## 6. Release and acceptance checklist

- [ ] Re-run and complete OEnd PR #371 CodeQL; merge only when all required checks pass.
- [ ] Configure and verify required rulesets for OHub, O and OPoint; independently confirm the existing Omy Play/OEnd rulesets.
- [ ] Reconcile Omy Play PR #179 and Opoint PR #166 against current main without losing unique work.
- [ ] Keep the six Worker security/data boundaries unless an explicit architecture review proves a safer consolidation.
- [ ] Verify the 24 November 2026 scheduled backup run, all eight instances and all manifests.
- [ ] Produce a portable SQL archive and complete an isolated restore rehearsal before declaring recovery certified.
- [ ] Re-run production Telegram-auth retirement and Otya ID sign-in smoke tests after identity/routing changes.
- [ ] Complete FCM and Omy Play Android physical-device tests, including install/upgrade, background playback, interruptions, offline behavior and signed release verification.
- [ ] Complete Opoint branch-scoped workforce, ledger, provider sandbox, reconciliation and rollback acceptance before enabling any live money movement.
- [ ] Reassess repository visibility only after the public workflow-build phase is complete.

No paid feature, production provider execution, destructive migration, Worker removal or repository privacy change is authorized by this document.
