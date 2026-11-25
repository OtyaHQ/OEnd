# Single public entry point and controlled runtime consolidation

**Status:** Architecture proposal for review  
**Last checked:** 2026-11-25  
**Scope:** Frontend access, public API surface, internal service boundaries, data ownership and operational simplification  
**Production changes:** None. This document does not deploy, delete, rename or rebind production resources.

## 1. Decision

Otya should expose one public API hostname and one application edge: **OEnd**.

A web browser should not call identity services, product services, provider APIs or database services directly. The browser should call same-origin routes on the website it is using. Those routes are the server-side backend-for-frontend (BFF). The BFF checks the session, validates the request and calls private services through Cloudflare Service Bindings.

Native mobile applications cannot use a browser-hosted BFF in the same way. They should call only the Otya public API gateway at `https://api.otya.site/v1/*`. That gateway routes to the same private services. Mobile clients must never contain provider credentials or internal service URLs.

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
  +--> identity service
  +--> product-domain services
  +--> owner control plane (owner-only, approval-gated)
  |
  +--> data stores through the service that owns them
```

The browser does not receive internal service names, database identifiers, provider tokens or privileged credentials. It uses relative same-origin URLs such as `/api/session`, `/api/profile` or product-specific BFF routes. The browser is not granted direct database or storage access.

A product dashboard may use its own branded hostname while still being served by OEnd. A branded hostname does not require a new API or a new Worker. Attach a hostname only after the user interface, session handling, permissions and end-to-end tests are production-ready.

### Native mobile

```text
Native application
  |
  | HTTPS, one base URL
  v
https://api.otya.site/v1/*
  |
  v
OEnd API gateway
  |-- request validation, authentication and rate limits
  +--> private identity and product services
```

The mobile application has one base URL. Authentication, profile, update, device, feedback and product data operations are grouped under the same versioned API contract. The app must not call private services or a provider directly.

### Provider callbacks

External providers call narrowly scoped callback routes on the OEnd API edge. OEnd verifies provider signatures, timestamp tolerance, replay/idempotency rules and payload limits before passing events to the owning internal service. Outbound provider calls use server-side credentials only.

## 3. Public API design

Keep one hostname: `api.otya.site`. Keep one versioned public contract: `/v1`. Do not create a separate API hostname for each product or vendor.

Suggested resource groups:

| Route group | Purpose |
|---|---|
| `/v1/auth/*` | Sign-in, OTP, refresh, logout and account recovery |
| `/v1/me` | Current person profile and safe account summary |
| `/v1/omy/*` | Media-app configuration, device, feedback, release/update and product APIs |
| `/v1/opoint/*` | Company, branch, workforce, retail, inventory and agency operations |
| `/v1/notifications/*` | User notification preferences and delivery status |
| `/v1/webhooks/*` | Signed provider callbacks only |
| `/v1/owner/*` | Owner control-plane actions, restricted to authorized owner sessions and explicit approvals |

These are route groups within one API, not separate API deployments. Keep ordinary CRUD resource-oriented. Use explicit action routes only for business transactions that need a named command, such as approving a payout, closing a shift or issuing a refund. Do not create a new endpoint for each screen component or button.

Maintain one OpenAPI contract as the public source of truth. Generate typed clients and shared request/response models from it. Give every response a stable error shape, pagination convention and request ID. Deprecate old paths only after client-version telemetry shows they are no longer used.

The existing Omy path `/omy-play` should remain as a compatibility alias during migration. Move new releases to the canonical `/v1/omy/*` group, verify adoption, then retire the alias under a documented deprecation policy. Do not break installed app versions.

Do not add GraphQL, a second gateway or another API-management layer merely for appearance. Add one only when there is a demonstrated requirement that the current REST contract cannot meet.

## 4. Private service communication

Product services should not expose public `workers.dev` or preview access for production traffic. Public access should terminate at OEnd. Internal calls use explicit Service Bindings with a small allow-list of caller-to-service relationships.

Use typed Service Binding RPC for internal domain operations where it simplifies the contract. Keep HTTP forwarding where it is needed for streaming, compatibility or callback pass-through. Do not convert every internal call just for the sake of conversion.

A domain service must still enforce its own authorization and invariants. The gateway is not a substitute for a business service checking company/branch membership or for the identity service applying account-security rules.

## 5. Reduce complexity without weakening security

The goal is one public entry point, one shared contract and a small number of clearly owned internal services. The number of Workers should be reduced only when two services genuinely have the same security boundary, release lifecycle and operational ownership.

Good candidates for consolidation are duplicated routers, repeated validation logic, duplicated notification clients, repeated API schemas, unused compatibility layers and redundant legacy resources.

Do not merge these boundaries merely to reduce a count:

- Person identity and account security.
- Retail and financial business operations.
- Owner-only privileged operations.
- Backup and recovery credentials and workflows.

A low-risk product module may be moved into the OEnd codebase if doing so materially reduces deployment and maintenance overhead. Keep its product data ownership and migrations clearly separated. Treat this as a code/runtime consolidation, not as permission for one product to write another product's data.

Retain independent service deployment when it provides real fault isolation, least-privilege access or different release cadence. A smaller Worker count is not automatically faster or safer. Cloudflare Service Bindings are designed for private Worker-to-Worker calls without public URLs or a separate service charge.

## 6. Data ownership and cleanup

Do not merge identity, retail/financial, media-product or owner-operations data just to lower the database count. Keep each product's records with the service that owns them.

For each suspected legacy database or storage resource, prove that no production service binding, scheduled job, workflow, queue consumer, migration or supported app version still uses it. Take a portable export, test a restore into an isolated resource, retain the agreed archive period, and only then schedule deletion.

A provider bookmark or point-in-time recovery marker is useful metadata but is not a substitute for a portable backup and a tested restore.

## 7. Authentication and authorization

- OID is the single person identity provider. Product profiles are not separate logins.
- Authentication answers who the person is. The owning product service answers what that person may do within a company, branch and product.
- Never trust a browser-supplied user ID, role, company ID, branch ID or approval claim. Derive identity from the verified session and membership/permissions from the owning service.
- Centralize role and permission definitions as a shared contract, but enforce them again in the owning service before a write.
- Keep OTP at the existing `A1234` format. Telegram remains outbound announcements and notifications only; it is not an authentication, OTP or recovery channel.
- For browser sessions use Secure, HttpOnly, SameSite cookies, strict same-origin/CSRF checks and host-only `__Host-` cookie names with `Path=/` and no `Domain` attribute. Do not share session cookies across every product subdomain.
- Rate-limit sign-in, OTP sends/attempts, password recovery, state-changing operations and expensive AI routes separately.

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
- Monitor error rate, p95/p99 latency, queue age, provider delivery failure, database errors, authentication abuse, backup age and restore-test status.
- Use synthetic end-to-end tests for sign-in, account recovery, app update checks, company/branch access and business write workflows.

## 10. Repository, deployment and operations simplification

- Keep one canonical API contract and shared packages for validation, errors, permissions, logging and request IDs.
- Keep app-specific UI and product domain rules with their owning product. Do not create a separate repo or Worker for every endpoint.
- Use shared GitHub workflow templates, but retain product-specific test and deployment gates.
- Protect `main` with pull requests, owner review, required checks, stale-approval dismissal and blocked force-push/deletion.
- Make implementation repositories private when source code and public documentation have been separated and verified. Keep OHub and the organization profile public.
- Use a single production promotion path with environment approvals, migration preflight, backup verification, health checks and rollback instructions.
- Maintain separate staging and production data. A staging test must not write to production databases, object storage, email audiences or live payment credentials.
- Keep provider execution disabled until the provider contract, credentials, webhook signature, reconciliation and recovery runbook are reviewed.

## 11. Migration sequence and acceptance gates

1. **Inventory only:** enumerate frontend network calls, API paths, service bindings, queue consumers, workflow triggers, webhooks, storage bindings and supported app versions. Tag every route as browser BFF, mobile public API, internal service call or provider callback.
2. **Contract first:** publish the OpenAPI v1 contract, common error/request-ID shape and typed client generation. Do not remove legacy routes.
3. **Web BFF:** move each browser feature to same-origin OEnd server routes. Validate session, origin, body limits, authorization and audit logging on the server. Confirm the browser no longer calls internal service hosts.
4. **Mobile gateway:** migrate Omy to canonical `/v1/omy/*` endpoints while maintaining `/omy-play` compatibility for deployed app versions.
5. **Private service review:** verify only OEnd has public application/API entry points; disable public/preview access on internal services; review every binding's least-privilege scope.
6. **Runtime consolidation decision:** move a product module into OEnd only after contract tests, data-binding review, traffic comparison, load testing and an independently deployable rollback are ready.
7. **Legacy resource cleanup:** retire old data stores only after no-reference proof, portable backup and restore rehearsal.
8. **Production acceptance:** test auth/session expiry/revocation, company and branch isolation, rate limits, idempotency, callback replay protection, notifications, observability and restore procedures. Only then consider DNS or runtime cleanup.

## 12. What is deliberately not being done

- No database is being merged or deleted in this proposal.
- No production Worker is being deleted or renamed.
- No payment provider is being enabled.
- No new public API host or gateway is being added.
- No legacy route is being removed before installed-client and request-telemetry checks.
