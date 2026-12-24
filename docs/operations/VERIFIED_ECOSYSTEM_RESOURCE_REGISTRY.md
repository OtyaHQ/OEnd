# Otya Ecosystem — Verified Resource Registry

> **Current naming notice (2026-12-25):** Historical inventory and reconciliation evidence only. For current approved display names and compatibility roles, use the [ecosystem naming standard](../architecture/ECOSYSTEM_NAMING_STANDARD.md). Names and ownership in historical sections are not current resource or legal verification.

**Inventory date:** 2026-10-29 (historical snapshot; see 2026-11-10 identity addendum)  
**Method:** Read-only GitHub repository inspection and Cloudflare account API inventory.  
**Status:** Partial inventory; not a production-readiness certification.

## Canonical service map

- **Otya Holdings Limited:** intended parent entity; URSB registration is in progress. This is not a statement that incorporation or merchant/provider-account transfer is complete.
- **Otya OS:** unified platform and ecosystem management.
- **Otya End:** the official name of the shared backend, integration layer, identity coordination, and operational controls. “Otya Server” is not the product name.
- **OtyaPoint:** own-shop retail and financial-agency application (legacy repository slug: `OmniPoint`).
- **Otya Media:** media player (repository: `OtyaPlayer`).
- **OtyaHub:** public developer/partner community.

Keep existing repository slugs and deployed resource names until a separately reviewed compatibility migration is approved. Names alone do not establish resource ownership.

## GitHub repositories observed

The following table is a historical observation from the inventory date (2026-10-29). Repository names have since been aligned to OtyaPoint, OtyaMedia and OtyaEnd; historical slugs below are retained as evidence, not as the current public brand or company name.

The authenticated GitHub connection listed these repositories under `PeterSmartLink`:

| Repository | Default branch | Intended role |
|---|---|---|
| `Otya-Server` | `main` | Existing GitHub repository slug for Otya End; preserve slug until a separately reviewed repository rename |
| `OmniPoint` | `main` | OtyaPoint shop and agency application |
| `OtyaPlayer` | `main` | Otya Media application |
| `OtyaHub` | `main` | Public developer community |
| `Next` | `main` | Role/ownership not established in this inventory; investigate before consolidation |

Repository access does not prove current deployment or health.

## Cloudflare account inventory

The read-only account inventory returned these Worker scripts:

- `otya-core`
- `otya-auth`
- `otya-next`

D1 databases returned:

| Database | ID | Configured role observed |
|---|---|---|
| `otya-store-db` | `ab157fc6-2cbb-4d46-9789-2e4392e16aea` | Otya core configuration binds this as `DB`; verify actual schema ownership and cross-service access. |
| `otya-auth-db` | `b05595f6-260a-4720-acca-4f8b13f5c43e` | Otya Auth identity data; keep distinct from product/shop records. |
| `omnipoint-dev` | `2c4de5d4-6898-4768-9a60-091bca7779b5` | Isolated OtyaPoint development D1 according to repository configuration and README. |

R2 buckets returned by the account inventory:

- `otya-player-releases`
- `otya-assets`
- `omnipoint-dev-private`
- `omnipoint-dev-backups`

Queues returned:

- `otya-push`, `otya-push-dlq`
- `otya-next-jobs`, `otya-next-jobs-dlq`
- `otya-release-events`, `otya-release-events-dlq`
- `omnipoint-dev-jobs`, `omnipoint-dev-jobs-dlq`

These are existence findings only. Queue consumers, access policies, lifecycle settings, backup contents, and runtime health require separate checks.

## Configuration comparisons

### Otya End (existing repository slug: `Otya-Server`)

The root `wrangler.toml` configures Worker `otya-core`, binds D1 `otya-store-db`, R2 `otya-player-releases`, KV, queues and service bindings to `otya-auth` and `otya-next`. Its routes include `petersmartlink.com` and subdomains. Treat this as production-sensitive.

Live Worker settings confirmed bindings named `DB`, `AUTH`, `AI_SUPPORT`, `PUSH_QUEUE`, `R2`, `KV`, analytics, and several secret binding names. Secret values were not read or recorded.

### OtyaPoint / legacy repository `OmniPoint`

Root `wrangler.toml` defines `omnipoint-dev-api`, D1 `omnipoint-dev`, R2 `omnipoint-dev-private` and `omnipoint-dev-backups`, KV namespace `69ca8a463e60410d907749d4e863faf4`, producer queue `omnipoint-dev-jobs`, and service binding `AUTH` to `otya-auth`. It sets `workers_dev = false` and has no route in the file.

The Worker script `omnipoint-dev-api` was **not** present in the live Worker script list during this inventory. Therefore its configuration is not proof of a deployed endpoint. Do not deploy or apply remote migrations until preview routing, Access protection, auth contracts, and environment bindings are verified.

The repository README states that the development stack was created and core/company/staff migrations applied to the isolated D1 database; it also states that the Worker is undeployed and payment operations are not active. This statement is repository documentation, not an independent database migration-history query in this inventory.

## Known blockers / follow-up

1. **P0 — OtyaPoint dev runtime:** Reconcile the missing live `omnipoint-dev-api` script with its Wrangler config and verify exact live D1/R2/KV/queue IDs, migration state, and auth service binding before any deployment.
2. **P0 — Supabase removal:** `OmniPoint/package.json` still declares `@supabase/ssr`, `@supabase/supabase-js`, Prisma, and PostgreSQL-era scripts. Map every active import/data path before removing dependencies; do not delete any external database or data as part of code cleanup.
3. **P0 — Otya End security:** The existing GitHub issue #233 documents high/critical runtime dependency findings. Patch compatible versions and run the repository's complete checks before production deployment.
4. **P1 — Payment integration:** Provider-neutral payment/reconciliation schema work exists in open PR #49; provider scaffolds are described as not yet wired to application routes. Keep provider traffic disabled until reviewed tests, idempotency, reconciliation, and explicit production authorization.
5. **P1 — Recovery:** The backup verification workflow in PR #46 has not yet completed a remote export/restore according to its description. Run only against the isolated development database and verify the result before treating recovery as proven.
6. **P1 — Ecosystem inventory:** Investigate repository `Next`, all service bindings, queue consumers, D1 migration tracks, Access policies, and account/domain ownership before consolidation or deletion.

## Safety rules

- No secret values, tokens, customer data, or financial rows belong in this registry.
- No automatic deletion, repository renaming, remote migration, DNS/secret change, production deployment, or live payment operation.
- Use synthetic data for tests; isolate development and production resources.
- Treat provider requests as untrusted and require server-side authentication, staff membership, least-privilege roles, idempotency, audit trails, and reconciliation.
- Update this registry only with dated evidence and distinguish **verified**, **documented**, **unverified**, and **unknown** states.

## Verification scope and limitations

Verified by read-only calls on 2026-10-29: repository listing, root Wrangler configuration files, package manifests, Worker script listing, Worker settings/binding names, D1 database listing, R2 bucket listing, and queue listing. No secret values, customer rows, financial rows, or payment credentials were read. No resource was changed by the inventory calls.


## Additional live verification — OtyaPoint D1

A read-only D1 query was run against database `omnipoint-dev` (ID `2c4de5d4-6898-4768-9a60-091bca7779b5`) on 2026-10-29.

- The `d1_migrations` table exists.
- The recorded migration names are `0001_core.sql`, `0002_company_scope.sql`, and `0003_staff_profile.sql`, all recorded at `2026-10-28 09:37:58`.
- SQLite metadata lists the expected nine core `omni_*` tables: products, retail sales, sale lines, stock movements, agency transactions, ledger entries, reconciliation sessions, audit events, and staff memberships.
- Queries read only schema metadata and migration names/timestamps; no business rows were queried or changed.

This strengthens confidence that the isolated development schema is present and has its three expected migrations recorded. It does **not** prove a Worker is deployed, the frontend is connected, auth is end-to-end tested, backups can be restored, or payment operations are production-ready.


## Reconciliation addendum — 2026-10-30

This addendum supersedes earlier inventory statements where they conflict with the later read-only account and repository checks. The 2026-10-29 sections above are retained as historical observations, not as the current resource map.

### Current OtyaPoint D1 configuration and recovery evidence

The current OtyaPoint repository configuration targets D1 database `otyapoint-db` (ID `65cc4aee-154a-474f-9ed4-aabea0924c98`), not `omnipoint-dev`. Preserve both databases until a separate data ownership and migration review explicitly authorizes a change.

Current repository migration sequence:
- `0001_core.sql`
- `0002_company_scope.sql`
- `0003_staff_profile.sql`
- `0004_sale_request_fingerprint.sql`
- `0005_company_scoped_sale_idempotency.sql`

The configured OtyaPoint Worker entry is `cloudflare-api/src/index.ts`, with script name `otyapoint-api`; its live deployment is still **unconfirmed**. The Wrangler config targets `otyapoint-db`, R2 buckets `otyapoint-private` and `otyapoint-backups`, KV namespace ID `69ca8a463e60410d907749d4e863faf4`, queue `otyapoint-dev-jobs`, and service binding `AUTH` to `otya-auth`. Configuration is not evidence that the Worker is deployed or that the auth bridge is trusted.

The read-only inventory identified the additional D1 database `otyapoint-db`; the earlier `omnipoint-dev` database remains a distinct legacy/development resource. Although the core schema objects were similar in both databases during the inspection, their `d1_migrations` history differs. Do not copy data, point a Worker at the other database, or assume the two databases are interchangeable.

### Recovery evidence

Point-in-time SQL snapshots were stored in R2 and read back:
- `d1/otyapoint-db/2026-10-30-recovery.sql` — 11,241 bytes; SHA-256 `21051eee120339be5eec44255a2944e596b34af299590cd9cf62f85b51bd564a`.
- `d1/omnipoint-dev/2026-10-30-recovery.sql` — 11,175 bytes; SHA-256 `b44fc62409ba6381229c3d3dfa227b0084545649bc79f07c7053a73a34bae93e`.

Both snapshots were restored into isolated EU verification databases `otyapoint-restore-verify-20261030` and `omnipoint-restore-verify-20261030`. Verification reproduced 35 schema objects, three migration records, and the observed core row counts. These are point-in-time snapshots and isolated restore tests; **they do not establish a recurring backup schedule, current data freshness, or production disaster-recovery readiness**. Retain the snapshots and verification databases until a separate retention review.

### Current OtyaPoint application status and blockers

- Merged sale idempotency and D1 atomicity regression tests now cover retry conflicts, concurrent requests, rollback, foreign keys, stock-trigger conflicts, and balanced ledger behavior using isolated test databases.
- New non-cash sale/payment processing remains disabled; these changes do not authorize or perform live payments.
- Supabase and Prisma dependencies/scripts remain in the current `main` package manifest. Do not remove them until active imports and routes are migrated and build/test checks prove the Cloudflare path works independently.
- The local dashboard-to-Otya Auth bridge remains unverified: it mints an HS256 token with a different secret and a local staff identifier, while Otya Auth validates with its own configured secret. Do not enable this bridge in production until the identity, signing, audience/issuer, expiry, and authorization contract is corrected and tested end to end.
- No verified deployment of `otyapoint-api` has been established by this reconciliation.

### Current preservation and safety rules

- Keep `otya-auth-db`, `otya-store-db`, `otyapoint-db`, and `omnipoint-dev` distinct until schema ownership and migration history are reviewed.
- Keep R2 release assets and both OtyaPoint recovery snapshots. Do not clean up legacy resources solely because a newer canonical name exists.
- No production deployment, DNS/secrets change, remote migration, resource deletion, or payment activation is authorized by this registry update.


## Identity reconciliation addendum — 2026-11-10

- **Public umbrella brand:** Otya.
- **Intended parent entity:** Otya Holdings Limited; URSB registration is in progress. Do not present it as incorporated until the Certificate of Incorporation has been issued.
- **Current individually-held merchant/provider account holder:** Peter Katabira, where the provider or contract currently identifies an individual account holder.
- **Product identities:** OtyaPoint (shop and agency operations), Otya Media (Android media app), OtyaHub (developer and partner community), Otya OS (unified platform), Otya End (shared backend), and Next (assistant).
- **Repository status:** current repositories include `OtyaEnd`, `OtyaPoint`, `OtyaMedia`, and `OtyaHub`. The earlier names in the table above are historical repository slugs, not public product labels.
- **Provider transition:** no merchant legal-name, KYC, settlement, or credential transfer is implied by this branding update. Follow the OtyaPoint merchant-identity migration runbook and obtain provider approval after incorporation.

No Cloudflare resource, GitHub repository name, DNS record, account, customer row, financial record or provider credential is changed by this addendum.
