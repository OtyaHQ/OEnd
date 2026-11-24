# OWeb website and Worker extraction

**Status:** reviewed migration plan; production routes are unchanged.

## Decision

Give the public website its own repository, OtyaHQ/OWeb, and its own Cloudflare Worker, oweb. The website has a separate content/design release cycle and should not need a shared-backend deployment every time its public pages change. Do not create Workers for individual pages: one website Worker is enough.

## Important repository conflict

The repository currently called OWeb is not website source. Its main README is titled OHub and the repository contains public developer documentation, product guidance, release news and safe API examples. The organization profile also links to it as OHub.

The correct repository map is:
- OWeb: public website source and website deployment pipeline.
- OHub: public developer and partner documentation; keep public.
- .github: organization profile and public community-health files; keep public.
- OEnd: shared APIs, identity integration, webhooks, notification services and background work.

The existing documentation repository must be renamed from OWeb to OHub before a fresh OWeb website repository can be created. The connected GitHub actions available here cannot rename or create repositories. Do not overwrite the current OWeb/OHub documentation repository or create a duplicate under a confusing name. Update links in the .github profile, OEnd and public repository maps after the rename.

## Cloudflare ownership target

The live inventory currently has these six custom domains on OEnd: otya.site, www.otya.site, docs.otya.site, status.otya.site, space.otya.site and api.otya.site. No oweb Worker exists yet.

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

Keep the existing `opoint` Worker inaccessible from `workers.dev`. Attach the `opoint.otya.site` Custom Domain only after its static asset build, host-specific OEnd BFF, origin/CSRF rules, role/branch checks, deep links and rollback have passed in staging. The app hostname is public to reach the sign-in screen, not public to read company data. Do not use Cloudflare Access as the normal staff gate: company staff are external customers, not members of the Otya Cloudflare team.

Browser sessions must be host-only, Secure, HttpOnly and SameSite; do not share OPoint refresh cookies with all sibling subdomains. Mutations require CSRF and exact Origin checks. OID authenticates a person; OPoint separately authorizes company, branch, role and financial scope on every request. Android continues to use OID-issued tokens.

### Omy Play consumer entry

Omy Play is public-consumer software. Any user may register or sign in to Omy's consumer account; no business invitation or OPoint company membership is required. The current Flutter Android application remains the primary media experience and its existing product-scoped account flow must be preserved.

Use `omy.otya.site` as the Omy public entry and future browser companion origin. Initially, OWeb may serve a public Omy product entry/download/account-information page there. Only add browser account features that have a genuine use case; local playback, Private/Vault, media scanning, Nearby Send and local files remain device-local. Do not expose the private `omy` API Worker directly on this hostname. Omy API traffic continues through the approved OEnd gateway/service binding.

If a browser companion is later built, Omy owns its source and its app-specific release; OWeb or the existing private Omy Worker can serve the built static assets after compatibility review. Do not add another Worker only to create a landing page. Any browser session gets its own host-only cookie and explicit OID policy.

### Identity and product authorization

OID is the shared identity service, not a shared product authorization system. Omy grants consumer account permissions. OPoint grants business membership, branch, employee role and financial permissions. A public Omy account does not automatically create an OPoint employee; an OPoint invitation does not expose Omy Private/Vault content. Telegram remains outbound communications only and is never sign-in, OTP, account linking or recovery.

OWeb and OEnd never read product databases. OWeb owns public presentation and any safe public entry pages. OEnd owns gateway/session integration. Product services enforce their own authorization and own their data.

## Migration sequence

1. Rename the current docs repository to OHub and create a clean OWeb source repository.
2. Extract only public presentation routes, components and required assets from OEnd. Do not copy admin pages, secrets, identity code or internal operations documents.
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