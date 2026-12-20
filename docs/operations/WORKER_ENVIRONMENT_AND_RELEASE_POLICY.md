# Worker environment and release policy — prototype phase

**Assessment date:** 20 December 2026  
**Scope:** O, OBackup, OEnd, OID, Omy and OPoint  
**Status:** Operating policy for the current prototype; not a production-readiness certification. The 26 November production version numbers below are historical; targeted staging inventory was refreshed on 20 December 2026. Refresh version and binding details before every release.

## Decision

Otya does **not** need a duplicate, always-on staging Worker for every product today. There are no active end users, and a six-Worker staging fleet would duplicate deployment settings, bindings, secrets, databases, monitoring and maintenance before there is a traffic or team need for it.

Use Cloudflare's native **Versions & Deployments** for releases, keep CI and local integration testing as the primary pre-merge checks, and send **100% of production traffic to one approved version** after the release gates pass. Do not introduce percentage-based gradual rollouts yet.

The targeted isolated OPoint/OID backend test environment is the safety gate for end-to-end tests that create identities, staff memberships, invitations, email events, financial records or provider state. Do not run those write tests against production merely because the prototype has no active users.

## Live Cloudflare baseline observed on 26 November 2026

The last read-only account inventory performed on 26 November 2026 found six canonical Workers:

| Worker | Latest observed version number | Latest deployment traffic |
|---|---:|---:|
| `o` | 36 | 100% to one version |
| `obackup` | 11 | 100% to one version |
| `oend` | 60 | 100% to one version |
| `oid` | 89 | 100% to one version |
| `omy` | 10 | 100% to one version |
| `opoint` | 16 | 100% to one version |

The live account read-back found `workers.dev` disabled and Preview endpoints disabled for all six Workers. No staging Worker was present in that historical inventory. On 20 December 2026 the account inventory confirmed the six production Workers plus `oid-staging` and `opoint-api-staging`, with `oid-staging-db` and `opoint-staging-db`. No Omy staging Worker, database or bucket exists. Provision no permanent Omy staging resources. Do not infer deployment or acceptance from a Wrangler file or a passing dry-run.

Cloudflare already creates a Worker version when code or configuration is uploaded. A standard `wrangler deploy` deploys the new version to 100% of traffic by default. The current single-version 100% deployments are the right prototype posture.

## Release procedure for this phase

1. **Pull request:** build, lint, type-check, unit and contract tests, migration checks, dependency audit, CodeQL/security checks and product-specific tests must pass.
2. **Local integration:** use `wrangler dev`, Miniflare/local D1 and explicit synthetic fixtures. External payment/provider calls and customer-facing email delivery stay disabled or mocked.
3. **Review and merge:** merge only the selected, reviewed changes to `main`. Do not merge stale branch snapshots just to move faster.
4. **Release authorization:** use the existing component-scoped deployment workflow and explicit release authorization. Deploy only the selected Worker and its reviewed configuration.
5. **Promotion:** use the normal single-version 100% deployment. Record the new version ID, deployment ID, source commit and actor in the release evidence.
6. **Smoke test and observe:** verify health/readiness and safe read-only product contracts, then inspect errors, exceptions, latency and critical synthetic transactions. Do not use production write paths as smoke tests.
7. **Rollback:** use Cloudflare's deployment rollback to send 100% of traffic to a known-good prior Worker version. Record the rollback version and reason, then investigate before retrying.

Before each release, verify Cloudflare's currently published version-retention limits. Keep a release record of the deployed version IDs rather than treating the dashboard history as the only long-term audit record.

## What each Cloudflare mechanism is for

| Mechanism | Use in Otya | Important boundary |
|---|---|---|
| **Versions & Deployments** | Keep the existing native release history and rollback capability for every production Worker. | A version captures Worker code/configuration/bindings, not the data state in D1, KV, R2 or Durable Objects. |
| **Version URL** | Optional inspection of one uploaded Worker version before promotion. | It uses the version's production resources. Never use it for tests that mutate production data. |
| **Worker Preview** | Future branch/PR runtime preview when the Worker needs a live URL before merge. | Preview settings must explicitly bind test resources. Two previews using the same D1 or KV ID share that data. Preview URLs are public by default; protect them with Cloudflare Access before sharing. |
| **Wrangler environment / staging Worker** | Only when a persistent, isolated integration target is required. | It is a separately named Worker with its own settings and bindings. It needs separately managed data resources and credentials. |
| **Gradual deployment** | Defer until real traffic and monitoring can support a meaningful canary. | It routes requests across two versions and introduces version-skew considerations. A small percentage is not meaningful when there are no active users. |

A Cloudflare Preview's service binding calls the configured target Worker's deployed version; it does not automatically bind to a matching Preview of that service. If an end-to-end Preview must call a non-production identity or business API, point it at a dedicated persistent test Worker rather than assuming the dependent service Preview will be selected automatically.

## Targeted staging backend

Before real staff onboarding or external pilot use, validate the existing deliberately small isolated backend test stack for:

- **OID test Worker + isolated OID D1/KV:** test account creation, email OTP, MFA, session refresh/revocation and consent without creating production identities.
- **OPoint API test Worker + isolated OPoint D1:** test company setup, invitations, membership activation, branch scope, work assignments, ledger and outbox behavior against synthetic data.
- **Dashboard Preview:** use a branch/PR Preview for the UI and bind it to those test backend Workers. A separate permanent dashboard staging Worker is not required for every pull request.

The test stack must have its own credentials and resource IDs. Keep transactional email disabled or routed to a controlled test sink, and keep AI, payment and provider execution disabled. Do not attach production cron schedules, queue consumers, custom domains or public routes to previews. Protect any shared test endpoint with Access or equivalent authentication. Never copy production databases into the test environment without a reviewed data-minimization and sanitization process.

This is the **targeted financial and identity staging stack**. Do not add permanent staging Workers or duplicate cloud databases for Omy, O, OBackup or OEnd. OWeb browser acceptance may use a temporary protected preview attached only to the isolated OPoint/OID test stack. Other products use local synthetic test fixtures and CI; production remains release-gated.

## Product-specific posture

- **Omy:** CI and real Android-device acceptance are more valuable than a permanent duplicate API Worker for a local-first media player. Use Worker versions for its backend changes; verify media playback, notifications, permissions, transfer and upgrade behavior on physical devices before publishing an app build.
- **Opoint:** use local D1/Miniflare and contract tests plus the existing isolated staging services. Before the first real staff onboarding, complete end-to-end identity, invitation, membership, branch and assignment tests on the isolated OID/OPoint test stack.
- **OID and OEnd:** changes affecting authentication, sessions, email, security, shared APIs or routing require stronger contract tests and an isolated end-to-end test path before they are enabled for real users.
- **O:** keep the owner-only boundary and AI write restrictions. Test with synthetic data; do not create a duplicate Worker solely for version promotion.
- **OBackup:** test bookmark capture and restore against disposable D1 databases. Never rehearse a restore against production; Worker rollback does not restore database contents.

## Database and rollback rule

A Worker rollback is **not** a database rollback. D1 schema/data, KV values, R2 objects and external provider state are not restored by selecting an older Worker version.

Use forward-only, backward-compatible migrations:
1. Add new tables/columns/indexes without removing old fields.
2. Deploy code that can tolerate both old and new schema shapes.
3. Backfill or migrate data under an explicit, observable procedure.
4. Switch reads/writes only after checks pass.
5. Remove obsolete schema in a later release, after compatibility and backup/restore gates.

Take and verify the appropriate backup before any production migration. For finance, identity, destructive schema changes or provider execution, require a dedicated isolated test and recovery rehearsal before activation.

## When gradual rollouts become worthwhile

Reassess canary deployment when Otya has real users, sustained request volume, reliable per-version observability, and an operational owner who can monitor and respond during the rollout. At that point, introduce a small percentage, inspect version-specific error/latency/business metrics, then increase traffic in deliberate steps. Do not keep a split deployment running without an observation plan or use it to compensate for missing integration tests.

Until those conditions exist, a tested single-version 100% deployment plus a verified rollback target is simpler and more honest for the prototype.
