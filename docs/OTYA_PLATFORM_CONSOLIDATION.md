# Otya public-surface and backend consolidation

**Status:** Phase 1 implemented in OEnd on 22 November 2026. Existing mobile and browser routes remain compatible while the versioned API is adopted.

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

External API clients use one host and three stable route groups:

| Public path | Internal target | Authentication |
|---|---|---|
| `/v1/auth/*` | OID service binding | OID's route-specific login, OTP or bearer rules |
| `/v1/opoint/*` | Private Opoint Worker, mapped to its `/v1/*` API | OID bearer token; Opoint resolves company, role, branch and work-area from D1 |
| `/v1/omy-play/*` | Private Omy Worker (product: Omy Play) | OID bearer token for account data; public health/latest metadata follows product policy |

OEnd dispatches these routes internally through the `AUTH`, `OPOINT_API` and `OMY_API` service bindings. The Omy Play product backend runs on the private Worker `omy`; the public `/v1/omy-play/*` contract and mobile-facing `/omy-play` aliases remain unchanged. It strips browser cookies before forwarding; the public versioned gateway uses explicit Bearer authorization, allows CORS only from `otya.site` and `space.otya.site`, rejects unknown `/v1` groups, sets no-store responses, and never exposes a Worker-specific hostname. The product Workers `opoint` and `omy` remain `workers.dev = false` and have no public custom domain.

Browser applications continue to use the same-origin OEnd `/api/*` backend-for-frontend. This is intentional: browser sessions use HttpOnly cookies and CSRF/origin protections, while mobile and external clients use explicit bearer credentials. The two modes share one public API gateway and one identity authority without sending session cookies to product Workers.

## Compatibility and migration

Existing `/auth/*`, `/api/opoint/*`, `/api/omy-play/*` and `/omy-play/*` paths are retained during migration because signed-in browser surfaces and installed mobile clients may still call them. Do not remove or redirect these aliases until the app versions using them have been measured, updated and given a deprecation window. New integrations must use `api.otya.site/v1/*`.

No public route should call a product Worker by a `workers.dev` URL or a second product-specific API domain. New service functions belong behind OEnd service bindings. Internal O AI owner functions remain in the authenticated O console and are not exposed as a general public chat API.

## End-to-end operating principles

- **One identity:** OID owns sign-in, OTP, provider identity and token verification. Product D1 stores business membership and permissions, never a second independent login identity.
- **One gateway:** OEnd owns hostname routing, versioned API routing, browser BFF, security headers, correlation IDs and public health.
- **Private products:** Opoint, Omy and O stay behind service bindings; no direct public Worker origins.
- **Event-driven work:** Queues handle retryable jobs; dead-letter queues hold exhausted work; Workflows coordinate multi-step releases; D1 is the business transaction source of truth.
- **Dynamic configuration:** feature flags and product settings are stored in the owning D1/KV/Worker configuration with audited, validated changes. Secrets stay in Cloudflare Secrets Store or Worker secrets, never in public config.
- **Operations:** Analytics Engine captures bounded request metrics; Worker observability and alert workflows detect incidents; public Status exposes only safe component state.
- **Recovery:** daily D1 Time Travel bookmarks for eight current and legacy databases are stored as private R2 manifests with checksum read-back. The manifests are not SQL dumps and do not certify restore. A disposable restore rehearsal and longer-term SQL archive path remain open.

## Deferred decisions

- Do not remove `space.otya.site` until OID cookies, Google sign-in, CSRF and sign-out are verified on the main origin. Telegram authentication is retired; Telegram is messaging-only.
- Do not remove legacy API path aliases until Omy Play mobile and Opoint browser clients have moved to the versioned gateway.
- Do not unpause AI Search, enable payment/provider execution, or enable FCM sending as part of routing consolidation.
- Do not add Durable Objects or Vectorize without a concrete stateful coordination or vector-retrieval workload.


## Private recovery service

**OBackup** is the canonical name for the platform's private D1 recovery Worker and Workflow. Its resource names are `obackup`, `OBACKUP_WORKFLOW` and `OBackupWorkflow`. On 23 November 2026, all eight configured D1 targets completed a first OBackup capture and each private R2 manifest passed HEAD size/ETag and GET read-back/SHA-256 checks. The legacy `otya-d1-backup` Worker and Workflow were then retired. D1 databases and R2 buckets were retained. The current mode stores Cloudflare Time Travel bookmark manifests only; it is not a SQL archive, remains subject to the account's seven-day retention and is not restore-certified. A disposable restore rehearsal and first scheduled 04:00 UTC dispatcher run remain outstanding.
