# Otya credential and deployment inventory

**Snapshot date:** 22 November 2026 (updated 23 November 2026 for Omy infrastructure cutover)  
**Scope:** OtyaHQ repositories and Cloudflare account `6c76d2a9e5f95d5f9b393e97374d9afb`  
**Purpose:** Record credential ownership and live bindings before moving deployment and runtime secrets out of GitHub. This document contains names and metadata only. It does not contain secret values.

## Executive state

- GitHub remains the source of truth for code, pull requests, CI, CodeQL, dependency review and explicit release approvals.
- Cloudflare owns the deployed Workers, D1, R2, service bindings and the existing Secrets Store.
- The current Cloudflare Secrets Store is `default_secrets_store` (`a1df6b906c6e4c1da6e7687330ea0f9c`). It contains the previously inventoried Workers-scoped secrets plus the newly created active Workers-scoped `OMY_FCM_TOKEN_ENCRYPTION_KEY` (ID `4f428d1730344390b3c312a99d0b7799`). The account currently allows one Secrets Store; creating another returned `maximum_stores_exceeded`.
- The deployed app Worker set at the snapshot time was `oid`, `o`, `oend`, `opoint` and the previous `omy-play` Worker; no Workers Builds configuration was associated with those scripts. The replacement `omy` Worker is prepared but not deployed yet.
- The GitHub deployment credentials are still used by active workflows. No GitHub secret has been deleted, no Cloudflare deployment identity has been rotated, and no production deployment was triggered during this inventory.
- Backup Worker PR #351 is merged, but its private Worker has not yet been deployed and no D1 backup schedules have been enabled. The existing GitHub backup workflows remain fallback.

## 1. Repository deployment identity inventory

| Repository | Workflow / purpose | Current credential source | Required control |
|---|---|---|---|
| OEnd | `.github/workflows/deploy.yml` — OID, O, OEnd, Opoint and Omy Play release orchestration | GitHub production Environment secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` | Keep until each Worker has a proven Cloudflare-native build/deploy path and rollback |
| OEnd | `.github/workflows/backup-core-auth-d1.yml` — legacy Core/Auth D1 backup fallback | GitHub `OTYA_D1_BACKUP_API_TOKEN` plus account ID; token is currently missing from the required credential check | Retain fallback code; cut over only after the private Cloudflare Workflow is manually verified and restore-tested |
| OPoint | `.github/workflows/deploy-api.yml` — private API production deploy | GitHub `production` Environment: `CLOUDFLARE_API_TOKEN`; account ID variable/default | Keep production gate and environment protection during migration |
| OPoint | `.github/workflows/deploy-opoint-staging.yml` — isolated staging API | `CLOUDFLARE_API_TOKEN_STAGING` and account ID | Keep isolated from production identity |
| OPoint | `.github/workflows/backup-d1.yml` — D1 backup | `OTYAPOINT_BACKUP_CLOUDFLARE_API_TOKEN` and account ID | Retain until its backup path has a verified Cloudflare-native replacement |
| Omy_Play | `.github/workflows/deploy-omy-play-production.yml` — production API | `CLOUDFLARE_API_TOKEN` and account ID | Keep manual production confirmation and rollback |
| Omy_Play | `.github/workflows/deploy-omy-play-staging.yml` — isolated staging API | `CLOUDFLARE_API_TOKEN_STAGING` and account ID | Keep isolated from production identity |
| O | Default-branch code search did not identify a Cloudflare deployment-token reference | Not established by this repository code search | Verify GitHub Environment/org secret usage before declaring it credential-free |
| OHub | Default-branch code search did not identify a Cloudflare deployment-token reference | Not established by this repository code search | Verify GitHub Environment/org secret usage before declaring it credential-free |

Do not remove a credential based only on its name or lack of a code-search hit. GitHub Environment and organization secret inventories are separate from repository source and must be inspected before deletion.

## 2. Cloudflare Secrets Store inventory

All listed records were returned as active and Workers-scoped. Secret values were not read; Cloudflare treats them as write-only.

| Secret name | Source status / known role |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Used by OEnd Telegram transport and OID Telegram Mini App binding |
| `RESEND_API_KEY` | Resend provider credential; store entry exists, but canonical OEnd and OID currently use separate Worker secret-text bindings |
| `TELEGRAM_LOGIN_CLIENT_SECRET` | Telegram login credential; canonical OID still has a direct Worker secret-text binding |
| `TURNSTILE_SECRET_KEY` | Turnstile server secret; canonical OEnd still has a direct Worker secret-text binding |
| `TELEGRAM_WEBHOOK_SECRET` | Bound to canonical OEnd |
| `NVIDIA_API_KEY` | Stored; no matching default-branch code reference was found in the targeted search. Audit before retaining or retiring |
| `OTYA_STORE_ADMIN_TOKEN` | Used by OEnd store/admin request signing in source; canonical OEnd live binding was not returned, while legacy `otya-core` still has a direct secret-text binding |
| `OTYAPOINT_BOOTSTRAP_SECRET` | Declared by OPoint API source; no canonical OPoint live binding was returned |
| `OTYAPOINT_INVITE_SERVICE_TOKEN` | OPoint-specific service token; OPoint source declares it, but canonical OPoint live settings did not return a binding |
| `QUICKTELLER_CLIENT_ID` | Payment-provider config entry; canonical OPoint live settings did not return a binding |
| `QUICKTELLER_CLIENT_SECRET` | Payment-provider config entry; canonical OPoint live settings did not return a binding |
| `QUICKTELLER_MERCHANT_CODE` | Payment-provider config entry; canonical OPoint live settings did not return a binding |
| `QUICKTELLER_PAY_ITEM_ID` | Payment-provider config entry; canonical OPoint live settings did not return a binding |
| `OPOINT_INVITE_SERVICE_TOKEN` | Bound to canonical OID for the Opoint invitation service |
| `OTYA_AI_CORE_SERVICE_TOKEN` | Bound to canonical OEnd and O |
| `OTYA_O_MAIL_SERVICE_TOKEN` | Bound to canonical OID and O |
| `RESEND_WEBHOOK_SERVICE_TOKEN` | Bound to canonical OEnd and OID |

The Store inventory is not proof that every secret is current or that a corresponding Worker is consuming it. Keep the binding owner explicit; do not bind every store entry to every Worker.

## 3. Live Worker bindings and prepared Omy cutover inventory

This is metadata from Cloudflare Worker settings and Secrets Store endpoints. It contains binding names and types only; no secret values were retrieved. `omy` is a prepared target, not part of the live Worker inventory yet.

| Worker | Existing Secrets Store bindings | Direct Worker secret-text bindings |
|---|---|---|
| `oend` | `OTYA_AI_CORE_SERVICE_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | `ADMIN_SESSION_SECRET`, `RELEASE_MANIFEST_HMAC_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY` |
| `oid` | `OPOINT_INVITE_SERVICE_TOKEN`, `OTYA_O_MAIL_SERVICE_TOKEN`, `RESEND_WEBHOOK_SERVICE_TOKEN`, `TELEGRAM_MINIAPP_BOT_TOKEN` (backed by store record `TELEGRAM_BOT_TOKEN`) | `AUTH_JWT_SECRET`, `RESEND_API_KEY`, `TELEGRAM_LOGIN_CLIENT_ID`, `TELEGRAM_LOGIN_CLIENT_SECRET` |
| `o` | `OTYA_AI_CORE_SERVICE_TOKEN`, `OTYA_O_MAIL_SERVICE_TOKEN` | None returned |
| `opoint` | None returned | None returned |
| `omy-play` (pre-rename Worker; deleted 23 Nov 2026) | None | Historical direct secret `FCM_TOKEN_ENCRYPTION_KEY` (no longer attached to a live Worker) |
| `omy` (prepared target; not deployed yet) | `FCM_TOKEN_ENCRYPTION_KEY` → active Workers-scoped Secrets Store record `OMY_FCM_TOKEN_ENCRYPTION_KEY` | None required as a direct Worker secret |

### Feature switches that must not change during credential work

Live Opoint values: `ENVIRONMENT=production`, `AI_ENABLED=false`, `PAYMENT_EXECUTION_ENABLED=false`, `PROVIDER_EXECUTION_ENABLED=false`.

Live Omy Play values: `ENVIRONMENT=production`, `AI_ENABLED=false`.

Keep these switches unchanged. The absence of a current Opoint binding is not authorization to turn on payments, provider execution or AI. Quickteller and bootstrap secrets stored in the account are not proof that the production Opoint Worker is configured or ready.

## 4. Legacy Worker caution

The legacy Workers `otya-core`, `otya-auth` and `otya-next` have been retired. The former Omy Play Worker `omy-play` was the pre-rename runtime for the same product, not a rollback source. It was deleted after the canonical `omy` Worker, OEnd service binding and `/omy-play` compatibility route passed production health, configuration, theme and device-token encryption checks. The legacy source D1 and R2 resources remain archived separately; do not expose or copy secret values.

## 5. Cloudflare deployment build state

- No Cloudflare Workers Builds configuration was associated with the five deployed app Worker script tags at the snapshot time. The new `omy` target will need a separate Build configuration if the account later adopts Cloudflare Workers Builds.
- The account's Builds token inventory returned one user-owned entry named `petersmart-link website build token`. Its intended repository, owner and current use have not been verified. Do not reuse or revoke it until that owner/purpose is confirmed.
- A Git repository connection/build configuration is not yet staged for a canonical Worker.
- Production branch protections, environment approval, preview isolation, build command, deploy command, bindings and rollback behavior must be proven on one Worker first. Do not enable automatic production deployments while creating the integration.

## 6. D1 backup credential constraint

The merged PR #351 introduces a private Cloudflare Workflow for one-database-per-run backups and keeps the GitHub backup workflow as a fallback. The new Worker expects `D1_BACKUP_API_TOKEN` from the existing Cloudflare Secrets Store, but that record does not exist yet.

The live Cloudflare permission-group inventory calls the required permission **D1 Write** and reports it as account-scoped (`com.cloudflare.api.account`). Cloudflare API token resource policies expose User, Account and Zone resources; they do not expose individual D1 database resource IDs. The D1 Write permission therefore cannot be truthfully limited to only the seven backup databases. The current account API also returned `is_selectable: false` for the permission group in its token-management context.

No D1 backup token was created. Do not create or authorize an account-wide D1 Write token until the account owner has explicitly accepted that scope and the permission can be provisioned through the supported Cloudflare control plane. The token must remain separate from the Worker deployment identity and be bound only to the private backup Worker.

## 7. Safe migration sequence

1. **Freeze the inventory.** Confirm owner, consumer, environment, rotation status and rollback for each GitHub credential. Inspect repository, Environment and organization secret metadata separately; do not print or export values into logs.
2. **Pick one low-risk canonical Worker.** OEnd/OID mail or service credentials are already represented in Secrets Store, but direct Worker secrets still exist. Before swapping a live binding, securely synchronize the authoritative GitHub secret into the Store or otherwise verify the Store value is current. Then bind only that Worker and run an authenticated service smoke test.
3. **Prove rollback.** Keep the old Worker secret and GitHub deploy path until the Store-backed binding passes production smoke and can be reverted. Then remove the old binding through a reviewed release.
4. **Move runtime secrets separately from deploy identity.** Move provider, signing and application secrets into Worker Secrets Store/Worker secrets first. Do not mix runtime-key cutover with Cloudflare Builds activation.
5. **Stage Cloudflare Builds for one Worker.** Verify the Git repository connection, immutable commit source, main-only production settings, build/deploy command, preview isolation, required review gate and rollback. Do not switch on automatic production deploy until the controls are proven.
6. **Migrate remaining canonical Workers one at a time.** Keep production and staging identities separate. Preserve Opoint payment/provider/AI flags as off until the service owner separately approves enablement.
7. **Retire GitHub credentials only after reference checks.** Search workflows, scripts, reusable workflows, Environment and organization secrets. Remove only the now-unreferenced credential after successful release smoke and rollback evidence.
8. **Complete backup cutover separately.** Resolve the D1 Write scope blocker, deploy the private backup Worker without schedules, run one manual backup per seven D1 databases, perform an isolated restore rehearsal, and only then add staggered schedules. Keep the GitHub fallback until the scheduled backend backups are proven.

## 8. Explicitly unchanged

This inventory does not change production Workers, D1, R2, payment/provider/AI feature switches, Cloudflare Builds, GitHub Environment protections, GitHub secrets, service tokens or backup schedules. No secret values were retrieved or copied. No legacy Worker or database was deleted.


## 9. Subsequent live-state update — 23 November 2026

The sections above are a dated snapshot and should not be read as the current deployment inventory. A subsequent connected-account verification on 23 November found the following changes:

- The canonical Omy Worker `omy` is deployed with the production D1 database `omy-prod-db`, private R2 bucket `omy-prod-assets`, OID service binding and Workers-scoped `OMY_FCM_TOKEN_ENCRYPTION_KEY`. The old pre-rename `omy-play` Worker has been deleted; it was not a rollback runtime. The legacy D1 source and asset bucket remain archived and are still covered by OBackup.
- The canonical OBackup Worker `obackup` and Workflow `obackup` are deployed with eight D1 bindings and three private R2 destinations. The first eight manual bookmark instances completed and each R2 manifest passed read-after-write and SHA-256 equality checks.
- The old `otya-d1-backup` Worker and Workflow were retired after OBackup passed those first-capture checks. No D1 database or R2 bucket was deleted. The capture mode is Cloudflare Time Travel bookmark metadata, not SQL exports; manifests remain `restoreCertified: false` and subject to the seven-day account retention.
- The six canonical `otya.site` Worker hostnames are attached to OEnd. The OEnd `OMY_API` service binding and `api.otya.site/omy-play*` compatibility route are verified against `omy`; the duplicate pre-rename Worker has been deleted.
- No credential values were retrieved, copied or rotated during this update. GitHub deployment credentials remain in use by the repository workflows; they should not be deleted until every workflow and Environment reference is audited and a least-privilege Cloudflare deployment identity is validated.


## 10. Verified post-rollout delta — 23 November 2026

This is the newest verified binding snapshot; earlier tables remain dated historical evidence.

- **Canonical runtime:** `o`, `obackup`, `oend`, `oid`, `omy`, `opoint`. The pre-rename `omy-play` Worker is deleted; `omy` is the renamed canonical Worker, not a rollback. The `Omy_Play` repository remains the product source repository.
- **OID:** live Worker secrets are `AUTH_JWT_SECRET` and `RESEND_API_KEY`. `ACCOUNT_ENCRYPTION_KEY` is bound from Cloudflare Secrets Store. Telegram Login secrets, Mini App token binding, Login username and redirect variables are absent. The retired Telegram-auth endpoint returns HTTP 410 under the production smoke test.
- **OEnd Telegram:** `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` remain bound to OEnd for outbound announcements, public posts, product/release updates and event notices. Do not remove or rotate these as part of identity cleanup. No Telegram credential is bound to OID for sign-in or account verification.
- **OID and product code:** the O app's trusted-device enrollment now uses verified email OTP followed by authenticator TOTP or a single-use recovery code before issuing a device-bound owner grant. The change is merged to the O app repository main after Flutter analysis, tests and Android debug APK build/output verification. It is not a signed app release.
- **Zone edge controls:** `otya.site` now has a custom three-rule WAF baseline and one Free-plan rate-limit rule for identity, owner/admin and chat paths. `petersmartlink.com` retains its own WAF and rate-limit rules as a compatibility zone.
- **Backups:** OBackup still uses D1 Time Travel bookmark manifests for eight current/legacy databases, not SQL exports. Every manifest remains `restoreCertified: false`. The private Worker has eight D1 bindings, three R2 backup destinations, and the O hourly trigger dispatches eight deterministic instances at 04:00 UTC. The next daily scheduled run on 24 November must be checked after it executes.
- **Credential boundary:** no D1 Write token was created. Cloudflare's D1 export permission is account-wide; do not authorize it without an explicit owner risk decision. The GitHub SQL export workflow has no token configured and must not be described as a successful SQL archive.
- **Deployment credentials:** GitHub production deployment credentials remain in use by active guarded release workflows. Do not delete them until every repository, environment and organization-secret reference is reconciled and a Cloudflare-native replacement is deployed and smoke-tested.

