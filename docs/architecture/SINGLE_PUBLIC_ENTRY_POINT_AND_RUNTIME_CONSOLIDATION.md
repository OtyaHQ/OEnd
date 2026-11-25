# OWeb frontend and OEnd backend separation

**Status:** Target architecture and migration plan  
**Date:** 2026-11-25  
**Production changes:** None in this document. Production routing must be changed only after OWeb is deployed and accepted.

## 1. Architecture decision

OWeb owns the public website and browser-facing application experience. OEnd is a backend platform only. OEnd must not be the long-term host for marketing pages, product landing pages, static website assets or general web UI.

The system has two public client entry patterns but only one public API gateway:

- Web browser: browser -> same-origin OWeb route -> OWeb server-side BFF -> private OEnd service binding -> private domain service.
- Native mobile: mobile app -> `https://api.otya.site/v1/*` -> OEnd API gateway -> private domain service.

A same-origin OWeb BFF route is not a second backend API deployment. It is the server boundary for the website, preventing browser code from knowing internal service topology or holding privileged credentials.

## 2. Target request flow

### Browser

```text
Browser
  |
  | Same-origin HTTPS: https://otya.site/api/*
  v
OWeb frontend Worker
  |-- SSR / pages / assets / route handling
  |-- server-side BFF: session, origin/CSRF, validation, rate limits
  |
  | Private Cloudflare Service Binding
  v
OEnd backend Worker
  |-- shared API contracts and authorization context
  |-- OID identity/session calls
  |-- product service routing and integrations
  |
  +--> OID
  +--> OMY
  +--> OPOINT
  +--> O (restricted owner operations)
  |
  +--> owning service's D1 / R2 data only
```

Browser JavaScript uses relative same-origin URLs. It must not call `api.otya.site` for ordinary website operations, must not know internal Worker hostnames, and must never connect directly to D1, R2, Resend, Telegram or payment providers.

OWeb server-side calls OEnd through a Cloudflare Service Binding. This call is private and does not require exposing another API hostname to the browser. OEnd then calls product services through its own narrow service bindings.

### Native mobile

```text
Omy / other native Otya applications
  |
  | One HTTPS base URL
  v
api.otya.site/v1/*
  |
  v
OEnd public API gateway
  |
  +--> OID
  +--> OMY / OPOINT product service as authorized
```

Mobile applications use one API base URL and one versioned API contract. No app contains provider credentials or internal Worker URLs.

### Provider callbacks

Providers call narrowly scoped webhook paths on OEnd. OEnd validates signature, timestamp tolerance, event ID, replay/idempotency rules and payload size before forwarding the event to the owning service. Provider secrets stay server-side.

## 3. Ownership and responsibility

| Component | Owns | Must not own |
|---|---|---|
| OWeb | Website UI, SSR, page routes, browser-facing BFF, navigation, public content rendering, downloadable public pages, SEO and accessibility | Product databases, identity authority, payment credentials, provider callbacks or domain business invariants |
| OEnd | Public API gateway, versioned contracts, server-side service orchestration, notifications, integrations, webhook ingress and shared platform APIs | Public website pages, marketing UI, product UI ownership or direct cross-product database writes |
| OID | Person identity, authentication, session and account security | Product/company roles as a universal grant |
| OMY | Omy media product rules, local-first connected features and Omy data | Shared identity or Opoint business ledgers |
| OPOINT | Retail, workforce, branch, inventory and agency business rules/data | Website content or identity authority |
| O | Owner-only AI/control-plane actions and approvals | Unapproved production or money movement |
| OBackup | Backup and recovery workflows, isolated backup access | Normal application API traffic |

Opoint dashboard and other product web surfaces may be delivered through OWeb. The domain service remains OPOINT and enforces its own company, branch and role permissions.

## 4. Public hostnames and migration

Target hostname ownership follows the reviewed OWeb extraction plan:

- `otya.site` and `www.otya.site`: OWeb corporate website.
- `docs.otya.site`: OHub public developer documentation, served by the accepted OWeb deployment.
- `status.otya.site`: public status presentation served by OWeb; live health data comes from an OEnd status API.
- `omy.otya.site`: OWeb's public Omy consumer entry/download and product-information page initially; only add browser account features when they have a genuine use case.
- `space.otya.site`: retain the existing isolated account/session surface on OEnd under the reviewed extraction plan. Keep it separate from the public corporate website and protect it with host-only sessions and server-side OID authorization.
- `api.otya.site`: OEnd API only.
- `opoint.otya.site`: OPoint-owned authenticated company workspace, fronted by OEnd's gateway/BFF boundary after OPoint staging acceptance.

Do not transfer a hostname until the new OWeb deployment serves the expected route, passes TLS/security and SEO checks, has production assets, and can complete real end-to-end API requests. Keep the current site working during transition. Use a tested cutover and rollback plan; do not leave two Workers competing for the same hostname.

Reference: [OWeb website and Worker extraction](OWEB_WORKER_EXTRACTION.md).

OEnd should end up with only the API hostname as its public custom domain. Internal service Workers should have no public hostname or `workers.dev` access for production workloads.

## 5. One API, not many APIs

Use one public API host and one versioned OpenAPI contract:

| Route group | Capability |
|---|---|
| `/v1/auth/*` | Authentication and account security through OID |
| `/v1/me` | Current person's safe profile and account summary |
| `/v1/omy/*` | Omy connected product operations |
| `/v1/opoint/*` | Opoint business operations |
| `/v1/notifications/*` | Notification preferences and delivery status |
| `/v1/webhooks/*` | Signed provider callbacks |
| `/v1/owner/*` | Owner-only operations, explicit approval and audit |

Do not introduce another gateway, API hostname, GraphQL service or service for every UI feature. Keep endpoint groups resource-oriented. Use explicit command endpoints only for high-value domain transactions that require strong idempotency and audit.

The canonical Omy path is `/v1/omy/*`. The older `/v1/omy-play/*` and `/omy-play/*` paths are compatibility aliases routed through the same OEnd gateway. The current Cloudflare `/omy-play*` route still targets OMY directly. The migration must:

1. Add a tested OEnd compatibility rewrite from `/omy-play/*` to the internal Omy gateway.
2. Keep the old path behavior and response headers stable.
3. Verify the OEnd service binding and test the old path through OEnd in staging.
4. Change the Cloudflare route so the legacy path terminates at OEnd, not directly at OMY.
5. Migrate new mobile releases to the canonical `/v1/omy/*` contract only after compatibility and telemetry are proven.
6. Remove the direct OMY route and old alias only after old supported app versions no longer depend on them.

Do not delete or re-route the current OMY direct route before the compatibility handler is deployed and tested. It is currently serving traffic and protects old app versions.

## 6. Dynamic website content

The website should be content-driven, not deployment-driven for routine changes. OWeb should render the site from a validated dynamic content model. OEnd owns the API and permission boundaries for the content resources.

The content model should include:

- Site-wide settings, announcement bars and navigation.
- Reusable pages composed from approved content blocks.
- Product cards, feature summaries and download/release metadata.
- FAQs, help content, public service notices and event announcements.
- SEO title/description, canonical URL, social preview and sitemap visibility.
- English and Luganda variants with explicit fallback behavior.
- Footer links, legal-policy versions and contact information.
- Feature flags and controlled experiments.

Publishing workflow:

1. Editor creates or changes a draft.
2. Server validates the block schema, URLs, media references, locale and publication window.
3. Authorized reviewer approves the release.
4. Publish creates a versioned content snapshot and audit event.
5. OWeb revalidates affected page/cache keys.
6. Rollback selects a prior published version without rolling back website code.

Keep structured content metadata in an existing appropriate data store through OEnd, and media in R2. Use the Worker cache for public page data with explicit invalidation. Never cache authenticated personal/company data as public content. Do not add another database or CMS vendor without a concrete need.

Feature flags must be server-controlled, typed, environment-scoped and auditable. A content editor or public config must never be able to switch on financial execution, access control bypass or privileged owner operations.

## 7. Speed and security

- Use SSR or pre-rendering for SEO-critical public pages; cache safe public content and static assets at the edge.
- Hydrate only interactive components; avoid large client bundles and repeated client-side API requests.
- Batch/aggregate page data server-side and parallelize independent OEnd calls.
- Use same-origin browser routes, host-only Secure HttpOnly SameSite cookies, CSRF/origin validation and session rotation.
- Do not put access tokens in localStorage or browser-visible configuration.
- Validate every request server-side; enforce tenant and branch scope in the owning product service.
- Apply rate limits, body limits, request timeouts and stable error formats.
- Attach one request/correlation ID from OWeb through OEnd to downstream services.
- Keep account, workforce, owner and transaction responses private/no-store.
- Log structured operational events without access tokens, OTP values, secret values or unnecessary personal data.
- Provide usable loading, empty, offline/unavailable, error, forbidden and success states.
- Accessibility: semantic HTML, keyboard navigation, clear focus states, reduced-motion support and contrast checks.
- Security headers: Content Security Policy, HSTS, frame protection, no-sniff and referrer policy appropriate to the app.
- Use Turnstile for abuse-prone public forms only with server-side validation.

## 8. Source and deployment boundaries

- OWeb has its own website source, build, preview, tests and deployment path.
- OEnd has backend-only source and deployment; no Next/OpenNext website assets should be required by its final runtime.
- A shared API contract and versioned client types prevent duplicate endpoint definitions.
- Build common packages for validation, errors, request IDs, API schema and authorization primitives instead of copying code.
- OWeb preview uses staging service bindings and staging data only.
- OEnd staging uses isolated D1/R2/Queues and test credentials.
- Production promotion requires green CI, reviewed PR, protected main, explicit environment approval, migration preflight, health checks and rollback plan.
- Keep OHub as public developer/partner documentation. It is distinct from the OWeb website application.
- Application source and internal operational documentation should be private when the repository structure and public documentation are separated.

## 9. Migration gates

1. **OWeb source readiness:** confirm the dedicated website app repository, framework, production build and Cloudflare Worker configuration. Do not reuse the OHub documentation-only repository as a website source without an explicit repo restructuring decision.
2. **OWeb staging:** deploy the site to a non-production hostname with OEnd staging service binding; exercise navigation, page data, forms, content publishing, authentication and error states.
3. **OEnd backend-only mode:** separate backend entrypoints from website rendering. Replace website-specific dependencies with the OWeb private service boundary; retain backend routes, queue consumers, workflows and callbacks.
4. **Single API gateway:** add and test Omy legacy rewrite, then route `/omy-play/*` through OEnd. Only after smoke checks remove the direct OMY Worker route.
5. **Domain move:** move website hostnames to OWeb after content parity, SEO, security, analytics and rollback tests. Retain only `api.otya.site` on OEnd.
6. **Acceptance:** run full browser and mobile tests, auth/revocation, tenant isolation, notifications, signed webhooks, dynamic content publish/rollback, CDN cache invalidation, performance and accessibility.
7. **Cleanup:** remove redundant OEnd frontend assets and UI code after no traffic remains; do not merge product data stores or delete compatibility APIs until client evidence allows.

## 10. Current-state caveat

The architecture document is a target, not proof that the split is deployed. The current OEnd deployment still serves website surfaces and UI code. The currently visible OWeb GitHub repository contains OHub documentation rather than a website app build. No production website hostname should be reassigned until the actual OWeb application source and Worker are available, built and accepted.

No production routing, API path, hostname, Worker, binding, database, secret or provider setting is changed by this plan.
