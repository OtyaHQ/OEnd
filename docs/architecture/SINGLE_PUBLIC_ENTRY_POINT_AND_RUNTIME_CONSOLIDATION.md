# Single public entry point and controlled runtime consolidation

**Status:** Architecture proposal for review  
**Last checked:** 2026-11-25  
**Scope:** Frontend access, public API surface, internal Worker boundaries, data stores and operational simplification  
**Production changes:** None. This document does not deploy, delete, rename or rebind any production resource.

## 1. Decision

Otya should expose one public API hostname and one application edge: **OEnd**.

A web browser should not call OID, OMY, OPoint, O, Resend, payment providers or database services directly. The browser should call only same-origin routes on the website it is using. Those routes are the server-side backend-for-frontend (BFF). The BFF checks the session, validates the request and calls private services using Cloudflare Service Bindings.

Native mobile applications cannot use a browser-hosted BFF in the same way. They should call only the Otya public API gateway at `https://api.otya.site/v1/*`. That gateway routes to the same private services. Mobile clients must never contain provider credentials or service URLs.

This gives Otya one public API entry point without turning every business capability into one large, tightly coupled backend.

## 2. Client access model

### Web

```text
Browser
  |
  | Same-origin request: https://<product-host>/api/*
  v
OEnd application layer / BFF
  |-- session, CSRF/origin, request-size and rate-limit checks
  |-- authorization context and request ID
  |
  | Cloudflare Service Bindings (private)
  +--> OID       identity/session checks
  +--> OMY       Omy product functions
  +--> OPOINT    Opoint business functions
  +--> O         owner-only, approval-gated operations
  |
  +--> D1 / R2 through the owning service only
```

The browser does not receive internal Worker names, bindings, database identifiers, provider tokens or privileged service credentials. It uses relative same-origin URLs such as `/api/session`, `/api/opoint/*` or product-specific BFF routes. The browser is not granted direct database or storage access.

A future Opoint dashboard may use `opoint.otya.site` as its user-facing hostname while still being served by OEnd. A new hostname does not require a new API or a new Worker. Attach that hostname only after the dashboard is production-ready and its session, permissions and end-to-end tests pass.

### Native mobile

```text
Omy mobile app
  |
  | HTTPS, one base URL
  v
https://api.otya.site/v1/*
  |
  v
OEnd API gateway
  |-- request validation, authentication and rate limits
  +--> private OMY / OID service calls
```

The mobile application has one base URL. Authentication, profile, update, device, feedback and product data operations are grouped under the same versioned API contract. The app must not call OID, OMY, OPOINT or a provider directly.

### Provider callbacks

External providers must call narrowly scoped callback routes on the OEnd API edge. OEnd verifies provider signatures, timestamp tolerance, replay/idempotency rules and payload limits before passing events to the owning internal service. Outbound provider calls use server-side credentials only.

## 3. Public API design

Keep one hostname: `api.otya.site`. Keep one versioned public contract: `/v1`. Do not create a separate API hostname for each product or vendor.

Suggested resource groups:

| Route group | Purpose | Owner |
|---|---|---|
| `/v1/auth/*` | Sign-in, OTP, refresh, logout and account recovery | OEnd edge; OID identity service |
| `/v1/me` | Current person profile and safe account summary | OEnd edge; OID |
| `/v1/omy/*` | Omy app configuration, device, feedback, release/update and product APIs | OMY product module/service |
| `/v1/opoint/*` | Opoint company, branch, workforce, retail, inventory and agency operations | OPOINT |
| `/v1/notifications/*` | User notification preferences and delivery status | OEnd notification capability |
| `/v1/webhooks/*` | Signed provider callbacks only | OEnd ingress; owning service processes events |
| `/v1/owner/*` | Owner control-plane actions | O; restricted to authorized owner sessions and explicit approvals |

These are route groups within one API, not separate API deployments. Keep ordinary CRUD resource-oriented. Use explicit action routes only for business transactions that need a named command, such as approving a payout, closing a shift or issuing a refund. Do not create a new endpoint for each screen component or button.

Maintain one OpenAPI contract as the public source of truth. Generate typed clients and shared request/response models from it. Give every response a stable error shape, pagination convention and request ID. Deprecate old paths only after client-version telemetry shows they are no longer used.

The existing Omy path `/omy-play` should remain as a compatibility alias during migration. Do not break installed app versions. Move new releases to the canonical `/v1/omy/*` group, verify adoption, then retire the alias under a documented deprecation policy.

Do not add GraphQL, a second gateway or an API-management Worker merely to make the architecture look more sophisticated. Add one only when there is a demonstrated requirement that the current REST contract cannot meet.

## 4. Private service communication

OID, OMY, OPOINT, O and OBackup should not have public `workers.dev` or preview access enabled for production traffic. Public access should terminate at OEnd. Internal calls use explicit Service Bindings with a small allow-list of caller-to-service relationships.

Use typed Service Binding RPC for internal domain operations where it simplifies the contract. Keep HTTP forwarding where it is needed for streaming, compatibility or webhook pass-through. Do not convert every internal call just for the sake of conversion.

A domain service must still enforce its own authorization and invariants. The gateway is not a substitute for OPOINT checking company/branch membership or for OID applying identity security rules.

## 5. Worker count and service boundaries

### Current deployed layout

The live Cloudflare account currently contains six Workers:

| Worker | Keep responsibility |
|---|---|
| `oend` | Public web delivery, BFF, sole API ingress and shared integrations |
| `oid` | Person identity, authentication, sessions and account security |
| `omy` | Omy product APIs and app-specific product behavior |
| `opoint` | Retail, inventory, workforce and financial/agency business rules |
| `o` | Private owner AI and privileged control-plane operations |
| `obackup` | Isolated backup and recovery operations |

All six configured custom hostnames currently point to `oend`. The other Workers are internal service runtimes, not separate public API origins.

### Recommended consolidation: six to five Workers, only after proof

The first candidate for consolidation is **OMY into OEnd as a separately named code module/package**. OMY is not identity, financial-ledger or recovery infrastructure. Its routes can be served by the single OEnd edge, while its D1 data remains in `omy-prod-db` and its product tables and migrations remain owned by the OMY module.

Target footprint:

1. **OEnd** — public website/app edge, BFF, single public API gateway, integrations, notifications and the OMY API module after migration.
2. **OID** — private identity and account security.
3. **OPoint** — private business and financial operations.
4. **O** — private owner intelligence and approval-gated control plane.
5. **OBackup** — private recovery plane with backup-only access.

Do not merge OID, OPOINT, O or OBackup into the public OEnd runtime. Their security boundaries are more valuable than the small reduction in Worker count. In particular, never place backup credentials or unrestricted financial operations into the public edge merely to save one Worker.

If OMY requires independent release cadence, fault isolation or scaling, retain six Workers. Cloudflare Service Bindings are designed for internal service separation without public URLs and do not add service-binding latency or a separate service charge; fewer Workers is not automatically faster. Consolidate OMY only when reducing deployment and maintenance overhead is worth the loss of an independent runtime boundary.

No Worker should be deleted until its routes are moved, logs show no remaining traffic, scheduled/queue/workflow behavior is accounted for, rollback is tested and its data bindings are no longer required.

## 6. Data stores: simplify without destroying boundaries

The account currently has eight D1 databases:

- Current product/core candidates: `otya-id-db`, `otya-end-db`, `omy-prod-db`, `opoint-prod-db`, `o-prod-db`.
- Legacy candidates requiring a no-reference audit: `omy-play-prod-db`, `otya-auth-db`, `otya-store-db`.

Do not merge identity, Opoint financial/business records or Omy product data just to lower the database count. Keep each product's records with the service that owns them.

For each legacy database, prove that no production Worker binding, scheduled job, workflow, queue consumer, migration or supported app version still uses it. Take a portable SQL export, test a restore into an isolated database, retain the agreed archive period, and only then schedule deletion. A Time Travel bookmark is useful recovery metadata but is not a substitute for a portable SQL backup and a tested restore.

## 7. Authentication and authorization

- OID is the single person identity provider. Product profiles are not separate logins.
- Authentication answers who the person is. OPOINT and other domain services independently answer what that person may do within a company, branch and product.
- Never trust a browser-supplied user ID, role, company ID, branch ID or approval claim. Derive the identity from the verified session and the membership/permissions from the owning service.
- Centralize role and permission definitions as a shared contract, but enforce them again in the owning service before a write.
- Keep OTP at the existing `A1234` format. Telegram remains outbound announcements and notifications only; it is not an authentication, OTP or recovery channel.
- For browser sessions use Secure, HttpOnly, SameSite cookies, strict same-origin/CSRF checks and host-only `__Host-` cookie names with `Path=/` and no `Domain` attribute. Do not share session cookies across all `*.otya.site` subdomains.
- Rate-limit sign-in, OTP sends/attempts, password recovery, state-changing operations and expensive AI routes separately.

The existing OEnd Opoint proxy uses a parent-domain cookie scoped to `.otya.site`. Migrate that session to a host-only cookie before broadening dashboard use, with a controlled transition that logs out or refreshes existing sessions safely.

## 8. Notifications and background work

Use one server-side notification capability in OEnd. Product services emit domain events; OEnd owns delivery orchestration, templates, preferences and delivery records. Resend remains the transactional email provider. Telegram is a separate outbound broadcast/announcement adapter.

Use a queue for retryable, bursty delivery work such as emails, release notices and announcement fan-out. Use Workflows for genuinely multi-step operations that need durable waits, retries or operator approval. Add an outbox record in the owning database transaction so business changes and notification intent cannot silently drift apart.

Every event needs a stable event ID, idempotent consumer behavior, bounded retries, a dead-letter/review path and delivery status. Do not block a purchase, account update or other critical user request while waiting for email or Telegram delivery.

## 9. Performance and reliability standards

- The BFF may aggregate the small set of data needed to render a page, reducing browser round trips. Parallelize independent internal reads; avoid N+1 calls.
- Cache static assets, public release metadata and non-personal configuration. Use private/no-store for account, company, workforce, payment and other personalized responses.
- Put database queries behind domain services; add indexes based on real query plans and usage, not guesswork.
- Set explicit timeouts, bounded request bodies, response size limits and safe retry rules. Never retry a non-idempotent financial write blindly.
- Require idempotency keys for financial and other high-impact writes.
- Attach one request/correlation ID across OEnd and every internal service call. Emit structured, redacted logs; never log OTPs, access tokens, refresh tokens, secret values or unnecessary personal data.
- Monitor error rate, p95/p99 latency, queue age, provider delivery failure, D1 errors, authentication abuse, backup age and restore-test status.
- Use synthetic end-to-end tests for sign-in, account recovery, Omy update checks, Opoint company/branch access and business write workflows.

## 10. Repository, deployment and operations simplification

- Keep one canonical API contract and shared TypeScript packages for validation, errors, permissions, logging and request IDs.
- Keep app-specific UI and product domain rules with their owning product. Do not create a separate repo or Worker for every endpoint.
- Use shared GitHub workflow templates, but retain product-specific test and deployment gates.
- Protect `main` with pull requests, owner review, required checks, stale-approval dismissal and blocked force-push/deletion.
- Make implementation repositories private when the source and public documentation have been separated and verified. Keep OHub and the organization profile public.
- Use a single production promotion path with environment approvals, migration preflight, backup verification, health checks and rollback instructions.
- Maintain separate staging and production data. A staging test must not write to production D1, R2, Resend audiences or live payment credentials.
- Keep provider execution disabled until the provider contract, credentials, webhook signature, reconciliation and recovery runbook are reviewed.

## 11. Migration sequence and acceptance gates

1. **Inventory only:** enumerate all frontend network calls, API paths, Workers, bindings, queue consumers, workflow triggers, webhooks, D1/R2/KV bindings and app versions. Tag every route as browser BFF, mobile public API, internal service call or provider callback.
2. **Contract first:** publish the OpenAPI v1 contract, common error/request-ID shape and typed client generation. Do not remove legacy routes.
3. **Web BFF:** move each browser feature to same-origin OEnd server routes. Validate session, origin, body limits, authorization and audit logging on the server. Confirm the browser no longer calls internal service hosts.
4. **Mobile gateway:** migrate Omy to canonical `/v1/omy/*` endpoints while maintaining `/omy-play` compatibility for deployed app versions.
5. **Private service review:** verify only OEnd has public custom hostnames; disable Worker public/preview access on internal services; review every binding's least-privilege scope.
6. **OMY consolidation decision:** port OMY modules to OEnd only after contract tests, database binding review, traffic comparison, load testing and an independently deployable rollback are ready. Keep `omy-prod-db` separate.
7. **Legacy data cleanup:** retire old D1 databases only after no-reference proof, portable backup and restore rehearsal.
8. **Production acceptance:** test auth/session expiry/revocation, company and branch isolation, rate limits, idempotency, webhook replay protection, notifications, observability and restore procedures. Only then consider DNS or Worker cleanup.

## 12. What is deliberately not being done

- No database is being merged or deleted in this proposal.
- No production Worker is being deleted or renamed.
- No payment provider is being enabled.
- No public OID, OMY, OPOINT, O or OBackup API hostname is being added.
- No new API gateway or additional Worker is being created.
- No legacy route is being removed before installed-client and request-telemetry checks.
