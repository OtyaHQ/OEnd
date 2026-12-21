# Historical proposal: public website and Worker extraction

<aside>

**SUPERSEDED (2026-12-01):** This document's earlier assignment of OWeb to the public `otya.site` corporate website is no longer the accepted product direction. OWeb is now the customer-installed, authenticated Opoint browser workspace. The authoritative decision is [OWEB_CUSTOMER_INSTALLED_WORKSPACE.md](OWEB_CUSTOMER_INSTALLED_WORKSPACE.md).

Do not use the old hostname/Worker ownership tables or migration sequence below to move `otya.site`, `www.otya.site`, `docs.otya.site` or `status.otya.site` into OWeb. Keep those current routes and the existing Otya Opoint production profile unchanged. The corporate website needs a separate source/runtime decision. This historical file is retained for context only.

</aside>



**Status:** architecture approved; website extraction is not yet implemented and production routes are unchanged. Live repository/Worker inventory was rechecked on 2026-11-26.

## Decision

Give the public website its own repository, OtyaHQ/OWeb, and its own Cloudflare Worker, oweb. The website has a separate content/design release cycle and should not need a shared-backend deployment every time its public pages change. Do not create Workers for individual pages: one website Worker is enough.

## Current repository separation — verified 26 November 2026

The repository separation is already in place:
- **OHub** is the existing public developer and partner documentation repository. Keep its documentation, public examples and release news there.
- **.github** is the special public organization-profile and community-health repository.
- **OWeb** is a separate repository created for the public website application, but it is currently empty: it has no source files or commits on a usable `main` branch.
- **OEnd** remains the shared backend/API, identity integration, webhooks, notification services and background-work repository.

Do not rename OHub, repurpose it as the website, or overwrite its public documentation. Populate the existing empty OWeb repository only with the audited public website source and its deployment pipeline. Keep private admin pages, product data, identity/session implementation, internal operations documents and all credentials in their owning services/repositories.

## Cloudflare ownership target

The previously verified routing inventory places otya.site, www.otya.site, docs.otya.site, status.otya.site, space.otya.site and api.otya.site on OEnd. The 2026-11-26 live Worker inventory still contains only o, obackup, oend, oid, omy and opoint; there is no oweb Worker. Keep the current OEnd routes unchanged until OWeb has its own tested source, staging release and rollback.

Target ownership after staging acceptance:
- oweb: otya.site, www.otya.site, docs.otya.site and status.otya.site.
- oend: api.otya.site and space.otya.site.

The website Worker owns the single public Otya website, public pages, static assets, public news, sitemap, robots policy and public support content. OEnd keeps identity integration, API gateway, product bindings, email, Telegram outbound notifications, webhooks and background jobs. Do not move identity or product authorization into OWeb.

### One corporate website, product application subdomains

Keep one corporate website at `https://otya.site`. Do not create a separate Otya corporate site for each product. Give applications their own subdomains when their users, security boundaries or release cycles differ.

| Hostname | Purpose | Owner |
|---|---|---|
| `otya.site`, `www.otya.site` | Corporate home, about, product directory, news, contact and public support | OWeb |
| `opoint.otya.site` | Authenticated company workspace; OID sign-in followed by OPoint membership/branch/role checks | OPoint application, fronted by OEnd gateway |
| `omy.otya.site` | Public Omy consumer entry and future web companion; public user registration is permitted through OID, but no OPoint company membership is required | OWeb initially; Omy-owned browser build when one is ready |
| `space.otya.site` | Otya Account, devices, security and account settings | OEnd |
| `api.otya.site` | Versioned API gateway for mobile clients and approved integrations | OEnd |
| `docs.otya.site`, `status.otya.site` | Public developer docs and platform status | OHub / OWeb after accepted migration |
| `o.otya.site` | Future owner-only web workspace, if it is separated from Space | O, protected by Cloudflare Access and owner app authorization |

Keep `otya.site/opoint` as its existing public compatibility redirect to `/shop`. It is not the company portal. Public `/apps` and `/shop` remain on the corporate site. Do not expose OID or OBackup as public applications.

### OPoint company workspace

The Flutter Android + Web client is owned and built in the OPoint repository. The browser workspace opens at `opoint.otya.site`; OPoint supplies the UI/static asset bundle and Python business API. OEnd fronts the app hostname and preserves the existing browser BFF/session and gateway boundary, routing product operations through the private OPoint service binding. Do not copy the Flutter UI into OWeb or put OPoint business logic into OEnd.

Keep the existing `opoint` Worker inaccessible from `workers.dev`. Attach the `opoint.otya.site` Custom Domain only after its static asset build, host-specific OEnd BFF, origin/CSRF rules, role/branch checks, deep links and rollback have passed in staging. The app hostname is public to reach the sign-in screen, not public to read company data. Do not use Cloudflare Access as the normal staff gate: company staff are authorized Otya employees, not necessarily members of the Otya Cloudflare administration team. OPoint is a single-company installation, not a public tenant-registration service.

Browser sessions must be host-only, Secure, HttpOnly and SameSite; do not share OPoint refresh cookies with all sibling subdomains. Mutations require CSRF and exact Origin checks. OID authenticates a person; OPoint separately authorizes company, branch, role and financial scope on every request. Android continues to use OID-issued tokens.

### Omy Play consumer entry

Omy Play is public-consumer software. Any user may register or sign in to Omy's consumer account; no business invitation or OPoint company membership is required. The current Flutter Android application remains the primary media experience and its existing product-scoped account flow must be preserved.

Use `omy.otya.site` as the Omy public entry and future browser companion origin. Initially, OWeb may serve a public Omy product entry/download/account-information page there. Only add browser account features that have a genuine use case; local playback, Private/Vault, media scanning, Nearby Send and local files remain device-local. Do not expose the private `omy` API Worker directly on this hostname. Omy API traffic continues through the approved OEnd gateway/service binding.

If a browser companion is later built, Omy owns its source and its app-specific release; OWeb or the existing private Omy Worker can serve the built static assets after compatibility review. Do not add another Worker only to create a landing page. Any browser session gets its own host-only cookie and explicit OID policy.

### Identity and product authorization

OID is the shared identity service, not a shared product authorization system. Omy grants consumer account permissions. OPoint grants business membership, branch, employee role and financial permissions. A public Omy account does not automatically create an OPoint employee; an OPoint invitation does not expose Omy Private/Vault content. Telegram remains outbound communications only and is never sign-in, OTP, account linking or recovery.

OWeb and OEnd never read product databases. OWeb owns public presentation and any safe public entry pages. OEnd owns gateway/session integration. Product services enforce their own authorization and own their data.

## Migration sequence

1. Preserve the existing OHub documentation repository and the special .github profile repository. The separate OWeb repository already exists but is empty; use it as the new website source repository.
2. Audit and extract only public presentation routes, components and required assets from OEnd into OWeb. Do not copy admin pages, secrets, identity/session implementation, product data or internal operations documents.
3. Add only the public OWeb-to-OEnd service-binding calls that the pages need, with allowlists, timeouts and safe cache headers.
4. Deploy OWeb to a staging hostname. Test canonical URLs, redirects, SEO metadata, sitemap, robots, responsive layouts, accessibility, CSP, error states and all required public API calls.
5. Move the four public website hostnames only after staging acceptance. Keep api.otya.site and space.otya.site on OEnd.
6. Run production smoke checks and retain a tested rollback to the current OEnd routing.
7. Remove duplicate OEnd public-page code only after references, analytics, tests and access logs prove it is unused.

## Python-first policy

Prefer Python for new operational tools, audits, release helpers, internal APIs and business rules when the runtime fits. Keep tools dependency-light and use Python's standard library by default. Use pywrangler for new Python Workers after validating compatibility dates, packages, bindings and runtime limits.

Keep the existing Next.js/React interface in TypeScript. Do not rewrite browser UI in Python merely for language uniformity, and do not blanket-port stable JavaScript Workers. Migrate one backend service at a time only when tests show a clear benefit in maintainability, latency and reliability.

## Cleanup policy

A small page may be an intentional redirect; HTTP 410 may be a compatibility tombstone; and Telegram-named code may implement the still-required notifications bot. None is proof of dead code. Check imports, workflows, routes, bindings, tests, client versions and request logs before removal. Delete in small reviewed PRs with tests and rollback paths.

## Frontend and backend request boundary

OWeb is a separately deployed website Worker. The browser must not call product Workers, D1, R2, Resend or payment providers directly.

### Browser requests

1. Browser code calls relative, same-origin OWeb routes only, for example `/api/site/content/home` or `/api/account/session` where the route is owned by OWeb.
2. OWeb server-side handlers validate the session, origin/CSRF policy, request body, permissions and rate limits.
3. OWeb calls OEnd with a private Cloudflare Service Binding. The browser never receives internal service names, access tokens or provider credentials.
4. OEnd validates the shared request contract and calls the owning internal service through a narrowly scoped service binding.
5. The owning service enforces the final business permission and data-scope checks. OEnd is a gateway, not a replacement for product authorization.

### Native application requests

Native applications use one public API host: `https://api.otya.site/v1/*`. OEnd owns this gateway and routes product groups to private services.

| Canonical route | Purpose |
|---|---|
| `/v1/auth/*` | OID-backed authentication and account security |
| `/v1/me` | Current person's safe account summary |
| `/v1/omy/*` | Omy product API |
| `/v1/opoint/*` | Opoint business API |
| `/v1/notifications/*` | Notification preferences and delivery state |
| `/v1/webhooks/*` | Signed callbacks from approved providers |
| `/v1/owner/*` | Restricted owner actions with explicit approval and audit |

This is one API host and one versioned contract, not one API deployment per Worker, screen, product or provider. Use one OpenAPI specification to generate typed client contracts and shared validation/error models. Avoid creating endpoints solely for individual UI buttons; expose stable domain resources and explicit action commands only for important transactions.

### Omy API compatibility

The canonical route for new Omy clients is `/v1/omy/*`. Preserve `/v1/omy-play/*` and `/omy-play/*` as temporary compatibility aliases. Both aliases must route through OEnd to the private OMY service. Do not route new browser or mobile clients directly to OMY.

A Cloudflare zone route currently directs `api.otya.site/omy-play*` to the OMY Worker. The OEnd compatibility handler and contract tests are now merged to OEnd `main` in [PR #397](https://github.com/OtyaHQ/OEnd/pull/397). The Cloudflare direct route remains unchanged until that OEnd version is deployed and staging/production smoke tests confirm that old app paths, response bodies, download headers, update checks and device/feedback calls still work through OEnd. Only then move the zone route to OEnd. Retire legacy paths only after telemetry shows supported installed app versions no longer depend on them.

## Dynamic OWeb content

Routine public site changes should not require a website code deployment. OWeb renders validated content and settings owned through OEnd's content API.

### Content model

Keep the first version deliberately small and schema-driven. Reuse the existing OEnd shared data store for structured content metadata; use R2 for media assets. Do not add another database or an external CMS vendor without a concrete need.

A single versioned content-document model can support:
- Page records keyed by slug and locale.
- Validated page sections from an allowlist of blocks: hero, rich text, product grid, feature list, CTA, FAQ and download panel.
- Site-wide settings, navigation, footer links and contact details.
- Product entries, public release/download metadata and product announcements.
- FAQ/help pages, public service notices and events.
- SEO title/description, canonical URLs, social preview references and sitemap visibility.
- English and Luganda variants with explicit locale fallback.

Content payloads are structured JSON validated against a versioned schema. Do not render arbitrary scripts or unsanitized HTML from editable content. Only approved HTTPS URLs and known media keys should be accepted.

### Publishing and operations

1. Authorized editor creates a draft; the change is validated before storage.
2. Reviewer approves it where the content policy requires separation of duties.
3. Publishing creates an immutable revision and audit event recording actor, time and revision.
4. OWeb reads the published snapshot and caches only public content.
5. A publish event invalidates the affected page/cache keys and regenerates sitemap/metadata as required.
6. Rollback selects an earlier published revision; it does not require reverting website application code.

Support draft, review, publish, scheduled publish, archive and restore states. Provide preview links that cannot expose drafts to anonymous visitors. A content role must not grant access to identity settings, product administration or financial actions.

Cache public content at the edge with explicit versioning/invalidation. Use private/no-store for authenticated or company-specific responses. Keep content history and media object lifecycle covered by the platform backup policy.

### Runtime configuration and feature flags

Site settings and feature flags are server-controlled, typed and environment-scoped. They may change public presentation, banners, navigation, product visibility and rollout percentages. They must never enable financial provider execution, weaken authentication, bypass authorization or grant owner privileges.

## Performance, security and quality

- Use SSR or pre-rendered pages where SEO matters; hydrate only interactive components.
- Keep static bundles cacheable and small; avoid fetching every page section separately from the browser.
- Aggregate related reads server-side and parallelize independent requests.
- Use same-origin OWeb browser requests, host-only Secure/HttpOnly/SameSite cookies, strict CSRF/origin checks and session rotation.
- Apply route-specific request limits, timeouts, body-size limits, stable error codes and request IDs.
- Do not put access tokens in localStorage or public build-time configuration.
- Product services verify tenant, company, branch, role and action permissions for every protected operation.
- Redact logs and correlate OWeb, OEnd and service logs with one request ID.
- Provide loading, empty, offline/unavailable, not-found, forbidden, validation and recovery states.
- Keep semantic HTML, keyboard navigation, focus visibility, reduced-motion and contrast checks as release acceptance requirements.
- Use privacy-conscious analytics and do not collect sensitive account or media activity through public website analytics.

## Revised migration gates

1. Keep OHub as the public documentation repository and .github as the organization profile. Populate the already-created, currently empty OWeb repository with the reviewed public website source; do not rename or overwrite OHub.
2. Build the OWeb website Worker from source with its own CI, staging environment and production deployment gate. Do not put website code into the OHub documentation repository.
3. Configure OWeb's staging Service Binding to OEnd staging and test every required same-origin BFF route against staging services and data.
4. Confirm dynamic content draft/review/publish, localization, preview, cache invalidation, revision rollback, SEO, accessibility, responsive layouts and error states.
5. Stage the Omy legacy path through OEnd, then change the direct Cloudflare route only after successful end-to-end checks.
6. Move `otya.site`, `www.otya.site`, `docs.otya.site` and `status.otya.site` to OWeb after staging acceptance. Retain `api.otya.site` on OEnd and preserve the separate protected `space.otya.site` surface per the host ownership plan.
7. Run production smoke checks and retain a tested rollback to the existing OEnd website route until the new OWeb deployment is stable.
8. Remove OEnd's duplicate public website pages/assets only after no references or production traffic remain. Retain its backend integrations, service bindings, API, queues, workflows, callbacks and product orchestration.

