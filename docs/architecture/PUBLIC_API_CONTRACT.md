# Otya public API contract

**Status:** canonical gateway policy with partial route evidence  
**Reviewed:** 2026-12-21  
**Owner:** OEnd  
**Base URL:** `https://api.otya.site`

This document defines the Otya ecosystem public API entry point and compatibility rules. It does not certify every product route as implemented. Use the status labels below and check the owning service source and tests before publishing a route as available.

> **OWeb scope update — 2026-12-21:** OWeb is the private OPoint browser workspace for Otya's own company. It uses a same-origin BFF with OEnd/OID and OPoint behind private Service Bindings. There is no customer-hosted product or company self-registration profile. The corporate `otya.site` website remains separate and on its current OEnd asset path. See the [architecture index](README.md).

## Customer client foundation — 2026-12-22

`GET /v1/client/overview` is a read-only OEnd-owned public service catalogue contract (review branch, not production availability). `HEAD` and bounded approved-origin preflight are supported. The response shares the website's public service descriptions, identifies in-person service and explicitly reports online transactions as unavailable. No company, identity, stock, staff or financial data is queried. The new native application uses the same versioned host; authenticated requests and customer-specific receipts require separate ownership-scoped API contracts. Do not reuse retired media release or configuration paths.

## 1. One public API

Otya uses one public API hostname: `api.otya.site`.

Do not create a separate public API hostname or gateway for OID, Omy, Opoint, Resend, a payment provider, a UI page or each application feature. Product capabilities are grouped under one versioned path namespace and routed by OEnd through private Cloudflare Service Bindings.

### Client rules

| Client | Permitted entry | Rule |
|---|---|---|
| Opoint browser workspace | Same-origin OWeb routes, e.g. `/api/*` | Browser JavaScript calls OWeb only. OWeb validates the OID-backed host session and calls OEnd privately. |
| Native Otya apps | `https://api.otya.site/v1/*` | One API base URL per environment. Native apps never contain private Worker URLs or provider credentials. |
| Provider callbacks | Narrow, signed routes on OEnd | Verify provider signature, timestamp, replay protection, event ID and payload limits before sending an event to the owning product service. |
| Internal services | Cloudflare Service Bindings | Internal Worker calls are not public API endpoints and are not exposed to browsers. |

The OWeb BFF and OEnd gateway are different boundaries. OWeb is the same-origin browser/session boundary. OEnd is the public API ingress for Otya ecosystem apps. OWeb never connects directly to a database or provider.

## 2. Route group registry

The public route groups below define ownership. “Verified in source” means the gateway/service implementation and tests were found; it is not a production availability or SLA claim. “Target” means the route group is part of the approved design but still needs a full endpoint contract and acceptance tests.

| Public prefix | Owner | Status | Responsibility |
|---|---|---|---|
| `/v1/auth/*` | OID via OEnd | Verified in source | Sign-in, OTP, refresh, logout, account recovery and identity security |
| `/v1/me` | OID / OEnd | Target / exact response contract to publish | Safe summary for the authenticated person |
| `/v1/omy/*` | OMY via OEnd | Gateway route merged; production cutover pending | Omy connected-service API |
| `/v1/opoint/*` | OPOINT via OEnd | Verified in source | Company-scoped business operations |
| `/v1/notifications/*` | OEnd / owning service | Target; endpoint ownership to finalize | Notification preferences, delivery state and user-visible notices |
| `/v1/webhooks/*` | OEnd ingress, product-owned processing | Target; provider contracts are individually gated | Signed provider callbacks |
| `/v1/owner/*` | O via restricted OEnd route | Target; not a general public API | Owner-only operations with separate authorization, step-up and approvals |

These route groups are exposed through OEnd. OPoint and OWeb are restricted to authorized Otya company staff; public Omy signup never enrolls a user into OPoint. The exact endpoints, request/response schemas, permissions, rate limits and environment availability must be recorded in the OpenAPI specification and tests before a route group is declared complete. Do not infer that a route works simply because its prefix appears here.

## 3. Omy canonical and compatibility paths

The Omy product API Worker remains named `omy` and is called privately through the `OMY_API` binding. It must not be exposed as an independent public API hostname.

| Public path | Upstream mapping | Use |
|---|---|---|
| `/v1/omy/*` | OMY `/v1/*`; explicit APK asset paths map to OMY `/apk/arm32` and `/apk/arm64`; health maps to `/health` | Canonical path for new clients |
| `/v1/omy/health` | OMY `/health` | Health/readiness probe |
| `/v1/omy-play/*` | OMY `/v1/*` (except health) | Transitional alias |
| `/v1/omy-play/health` | OMY `/health` | Transitional health alias |
| `/omy-play/*` | OMY legacy `/omy-play/*`; OMY normalizes the prefix | Installed-app compatibility path |

The OEnd implementation for this mapping is merged to `main` and its gateway tests/security checks passed. The production Cloudflare zone route `api.otya.site/omy-play*` still targets OMY directly as of the last read-only audit. Deployment and end-to-end verification are required before moving that route to OEnd.

Omy's currently installed Flutter app continues using `https://api.otya.site/omy-play`. Do not change `Environment.workerUrl`, update checks, APK download URLs or app API paths until:
1. OEnd with production OID/OMY bindings is deployed.
2. The new gateway passes tests through staging.
3. All old endpoints and response headers are smoke-tested through OEnd.
4. The Cloudflare direct route is moved in a reviewed, rollback-ready change.
5. The installed app version rollout and telemetry support the canonical path.

### Verified Omy backend endpoint families

The Omy Worker source exposes these families; the gateway has explicit root-path mappings for health and APK assets. Verify any contract change against its tests before changing the API:

- Public configuration and themes: `/v1/config`, `/v1/themes`.
- Release metadata and downloads: `/v1/releases/latest`, `/latest`, `/apk/arm32`, `/apk/arm64`.
- Device registration, crash intake, feedback and ratings: `/v1/devices/register`, `/v1/crashes`, `/v1/feedback`, `/v1/ratings`.
- User notifications: `/v1/notifications`, `/v1/notifications/{id}/read`.
- Health: `/health`.

Legacy aliases such as `/api/app-config`, `/api/themes`, `/api/device`, `/api/crash-report`, `/api/feedback`, `/api/version`, `/check-update` and `/latest` remain part of the Omy compatibility surface until installed clients are migrated and usage data supports retirement.

## 4. Shared request conventions

These rules apply to new routes. Existing routes keep their published behavior until a versioned migration is approved.

### Authentication and authorization

- Native authenticated requests use an OID-issued access token in `Authorization: Bearer`.
- Browser routes use host-only Secure, HttpOnly, SameSite cookies at OWeb and server-to-server authorization to OEnd.
- Never forward browser session cookies to native bearer-token service routes.
- Never accept browser-supplied user IDs, company IDs, branch IDs, roles or approvals as authority.
- OID authenticates the person; the owning product service decides its permissions on each protected request.
- Opoint must validate active company membership, branch, role and financial permission. Omy validates product entitlements and device ownership. O owner actions require separate owner authorization and approval.

### Validation and failure handling

- Validate method, route, content type, request schema and body size before calling an internal service.
- Use explicit upstream timeouts. Return a controlled unavailable error when a required service binding is missing or unavailable.
- Do not expose internal hostnames, binding names, stack traces, D1 details, secret names or provider payloads in public error bodies.
- Return a stable machine-readable error code and a safe correlation/request ID. The existing routes still have multiple legacy error envelopes; normalize them only through a versioned contract change.
- Use private/no-store for identity, company, workforce, owner, payment and other personalized responses. Cache only explicitly public, non-personal data.

### CORS and browser policy

- Same-origin OWeb routes do not need cross-origin browser access.
- Native applications are not subject to browser CORS. Browser-facing cross-origin APIs, where explicitly required, use a strict Otya-origin allowlist; never use wildcard origins.
- Do not enable credentialed cross-origin requests for bearer-token mobile API paths. The gateway is the only CORS authority on these paths: it discards upstream CORS policy and cookies, applies the approved origin allowlist, and preserves existing `Vary` semantics.
- CORS is not authentication and does not replace server authorization.

### Writes, retries and money movement

- All state-changing operations validate the authenticated principal and product permission server-side.
- High-impact or financially material operations require an idempotency key and server-side duplicate protection.
- A timeout or missing provider response leaves a financial state pending/unknown. Do not blindly retry or display success.
- External callbacks are signature-verified, timestamp-bounded, replay-resistant and deduplicated by provider event ID.
- Queues and Workflows orchestrate retryable work; the owning product database remains the authority for business and financial state.

### Observability

- Generate or propagate one request/correlation ID from OWeb or the public gateway through every internal service call.
- Record route group, owning service, outcome, duration and sanitized error code.
- Never log passwords, OTP values, access/refresh tokens, session cookies, payment PINs, private media paths or full provider payloads.

## 5. Versioning and deprecation

- New public endpoints belong under `/v1`.
- Do not create `/v1/v1`, product-specific hostnames or one endpoint per screen component.
- Preserve existing installed-client paths as aliases when their behavior is still supported.
- A path may be retired only after supported app versions have migrated, request telemetry shows no material usage, the replacement is tested and a rollback period has passed.
- Breaking changes require a new contract version or a documented compatibility window; do not silently change response fields used by deployed APKs.
- A route registry entry is not a substitute for an OpenAPI operation schema.

## 6. OpenAPI and typed-client completion gate

A complete machine-readable OpenAPI specification and generated typed clients were not present in the repository at the 2026-11-25 review. This is a centralization gap.

The implementation sequence is:
1. Inventory route methods, request bodies, responses, auth requirements, rate limits, idempotency requirements and upstream mapping from the actual OID, OMY and OPOINT source.
2. Publish the single OpenAPI document under `openapi/otya-public-v1.yaml`.
3. Validate the document in CI; fail CI if implementation routes change without corresponding spec and contract-test updates.
4. Generate and publish typed clients/models for Flutter and any server-side TypeScript/Python consumers.
5. Add automated contract tests for success, authorization failure, validation failure, rate limiting, unavailable upstreams and compatibility aliases.
6. Maintain a deprecation/usage register for old paths.

Do not fabricate endpoint schemas where the owning service source has not been verified. It is preferable to mark a route group incomplete than publish a false contract.

## 7. Production boundary

This document is a contract and migration policy, not proof that every target route is live. Production deployments, route/DNS changes, database migrations, secret changes and provider activation retain their existing approval, backup, rollback and post-change verification gates.
