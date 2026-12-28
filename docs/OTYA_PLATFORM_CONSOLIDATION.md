# Otya public-surface and backend consolidation

**Status:** OEnd is the canonical gateway. On 25 December 2026 the live OEnd service bindings were verified without the retired Omy backend. Atlas and Otya ID retain compatible route identifiers. The retired media product is not an active service.

## Canonical public entry points

| Purpose | Canonical address | Policy |
|---|---|---|
| Website, product information, Help and Docs | `https://otya.site` | Main public origin |
| Documentation | `https://otya.site/docs` | Path on the main origin |
| Service status | `https://otya.site/status` | Path on the main origin; public-safe health only |
| Account and signed-in Space | `https://space.otya.site` | Kept separate while OID cookie and OAuth/session flows are isolated |
| External/mobile API gateway | `https://api.otya.site/v1` | Only public API hostname for versioned integrations |

The old `www.otya.site`, `docs.otya.site` and `status.otya.site` hostnames remain attached to OEnd for compatibility, but now return permanent 308 redirects to the canonical website paths. They should not be used in new links, emails, app configuration or documentation. `space.otya.site` remains separate deliberately until the account cookie, OAuth callback and cross-origin session migration has a tested single-origin plan.

## One public API gateway, multiple private services

External API clients use one host and two active route groups:

| Public path | Internal target | Authentication |
|---|---|---|
| `/v1/auth/*` | OID service binding | OID's route-specific login, OTP or bearer rules |
| `/v1/atlas/*` (canonical), `/v1/opoint/*` (compatibility) | Private Atlas API Worker (runtime identifier `opoint`), mapped to its `/v1/*` API | Otya ID bearer token; Atlas resolves company, role, branch and work-area from D1 |

OEnd dispatches these routes internally through `AUTH` and `OPOINT_API`. The versioned gateway uses explicit Bearer authorization, allows CORS only from `otya.site` and `space.otya.site`, rejects unknown `/v1` groups, sets no-store responses, and never exposes a Worker-specific hostname. The Atlas API Worker (`opoint`) remains private. OEnd also calls the private owner-intelligence service O through `AI_SUPPORT`.

Browser applications continue to use the same-origin OEnd `/api/*` backend-for-frontend. This is intentional: browser sessions use HttpOnly cookies and CSRF/origin protections, while mobile and external clients use explicit bearer credentials. The two modes share one public API gateway and one identity authority without sending session cookies to product Workers.

## Compatibility and migration

Existing `/auth/*` and `/api/opoint/*` paths remain compatibility aliases for active identity and Atlas clients. New integrations must use `api.otya.site/v1/*`. Retired media API paths (including `/v1/omy-play/*` and `/api/omy-play/*`) return HTTP 410 `product_retired` without touching identity, storage or another Worker. The public legacy support pages explain the retirement; they do not offer old APKs or forward requests.

No public route should call a product Worker by a `workers.dev` URL or a second product-specific API domain. New service functions belong behind OEnd service bindings. Internal O AI owner functions remain in the authenticated O console and are not exposed as a general public chat API.

## End-to-end operating principles

- **One identity:** OID owns sign-in, OTP, provider identity and token verification. Product D1 stores business membership and permissions, never a second independent login identity.
- **One gateway:** OEnd owns hostname routing, versioned API routing, browser BFF, security headers, correlation IDs and public health.
- **Private services:** Atlas API and O stay behind service bindings; no direct public Worker origins. The disconnected legacy `omy` Worker was deleted without force on 26 December 2026 after all direct ingress, binding, queue and schedule checks returned no reference.
- **Event-driven work:** Queues handle retryable jobs; dead-letter queues hold exhausted work; Workflows coordinate multi-step releases; D1 is the business transaction source of truth.
- **Dynamic configuration:** feature flags and product settings are stored in the owning D1/KV/Worker configuration with audited, validated changes. Secrets stay in Cloudflare Secrets Store or Worker secrets, never in public config.
- **Operations:** Analytics Engine captures bounded request metrics; Worker observability and alert workflows detect incidents; public Status exposes only safe component state.
- **Recovery:** daily D1 Time Travel bookmarks for current and retained legacy databases are stored as private R2 manifests with checksum read-back. The manifests are not SQL dumps and do not certify restore. The 24 November synthetic Time Travel rehearsal passed; portable archive verification remains outstanding.

## Deferred decisions

- Do not remove `space.otya.site` until OID cookies, Google sign-in, CSRF and sign-out are verified on the main origin. Telegram authentication is retired; Telegram is messaging-only.
- Keep active identity and Atlas compatibility aliases until client migration is verified. Retired media endpoints remain disconnected; remove backup-only databases only after the reviewed detach deployment and dependency/recovery checks.
- Do not unpause AI Search, enable payment/provider execution, or enable FCM sending as part of routing consolidation.
- Do not add Durable Objects or Vectorize without a concrete stateful coordination or vector-retrieval workload.


## Private recovery service

**OBackup** is the canonical name for the platform's private D1 recovery Worker and Workflow. Its resource names are `obackup`, `OBACKUP_WORKFLOW` and `OBackupWorkflow`. On 23 November 2026, all eight configured D1 targets completed a first OBackup capture and each private R2 manifest passed HEAD size/ETag and GET read-back/SHA-256 checks. The legacy `otya-d1-backup` Worker and Workflow were then retired. D1 databases and R2 buckets were retained. The current mode stores Cloudflare Time Travel bookmark manifests only; it is not a SQL archive, remains subject to the account's seven-day retention and is not restore-certified. The disposable native Time Travel rehearsal passed; a portable SQL archive rehearsal remains outstanding.

### 26 December retirement checkpoint

Cloudflare reported 24 successful scheduled captures over 24–26 December. The two inactive media databases have six seed/configuration rows each and no customer rows. The next runtime release removes both from the dispatcher, backup manifest/export inventory and readiness checks, while retaining the two legacy identity/core databases containing security and delivery audit history. The live topology inventory intentionally records their existing OBackup bindings until the deployment is verified. No database deletion is performed by CI or the release itself. Verify zero inbound bindings and the six-target backup run before releasing the two database slots. Historical private backup objects remain untouched.

## Single Otya operational-mail authority

Release and daily abuse reports use one OEnd reporting contract. The private
OID `/internal/notifications/oend/operational-report` capability accepts only
those two report purposes and fixes the destination from OID configuration.
An independently scoped Cloudflare Secret Store credential authenticates
the caller. It cannot submit a support reply, an OTP, a recipient, an
attachment or an arbitrary sender. OID's existing Resend transport remains
the provider authority. The account's live OEnd report destination and the
single OID administrator address were verified to match on 27 December.
The production flags in both Workers are off. Activate OID first in a
guarded rehearsal, validate local/synthetic acceptance and denial, then
switch the OEnd report caller. Never fall back to Resend after an ambiguous
OID request; a provider acceptance is not proof of delivery.
Keep health alerting independent pending an outage-safe alert path; the
legacy resend webhook verifier also remains until signed live acceptance.
Do not remove OEnd's existing provider key until those distinct dependencies
are retired. No new Worker, queue, database or paid subscription is required.
