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

### One public website with a private OPoint workspace

The canonical browser address remains `https://otya.site`. OPoint is not a second public website and does not need a separate `opoint.otya.site` domain. The public product directory is at `/apps` and the physical Opoint shop remains at `/shop`. Preserve the existing `/opoint` compatibility redirect to `/shop`. The authenticated staff app lives at `/portal/opoint/`.

| Request path on `otya.site` | Owner | OWeb behavior |
|---|---|---|
| `/`, public pages, news, contact, product pages | OWeb | Serve the public website |
| `/apps` and `/shop` | OWeb | Serve the public product directory and physical Opoint shop information; keep `/opoint` redirecting to `/shop` |
| `/portal/opoint/*` | OPoint | Forward unchanged through a private service binding to the existing `opoint` Worker, which serves its own Flutter Web assets |
| `/api/opoint/*` | OEnd | Forward the existing same-origin OPoint browser BFF through a private service binding to OEnd; retain its OID session refresh and OPoint upstream policy |
| `/docs/*`, `/status/*` | OWeb (after accepted extraction) | Serve public help/status pages or safe public status content |

The Flutter Web build remains in the OPoint repository beside the Android target. OPoint's own release workflow builds the same Flutter project for Android and Web, then packages the Web output as static assets with its private `opoint` Worker. This is an additional asset bundle on the existing product Worker, not a new Worker and not a new website. OWeb only dispatches `/portal/opoint/*` to that Worker using a service binding. OPoint owns app UI, feature releases, Python API, D1, R2, permissions and app tests; OWeb owns the public shell and the route table.

Use Flutter's `/portal/opoint/` base href/path configuration and Cloudflare asset `base_path`/SPA fallback for this prefix. Test deep-link reloads and static asset resolution. Scope Flutter's service worker/cache to `/portal/opoint/`; it must not capture `/`, `/apps`, `/shop` or any other public route. Keep the existing `/opoint` to `/shop` redirect intact. Keep public and portal cache policies distinct: public pages may be cacheable, while authenticated portal HTML/API responses must be private/no-store as appropriate. Never serve authenticated responses from shared public cache.

The browser portal preserves the existing same-origin `/api/opoint/*` BFF route, which OWeb forwards to OEnd; OEnd retains its OID session-refresh and OPoint service-binding protections. Android clients and approved integrations continue to use `api.otya.site/v1/opoint/*` with OID bearer tokens. OEnd remains a gateway only and must not acquire OPoint's business rules.

OID remains the identity authority. Use Secure, HttpOnly, SameSite browser sessions, CSRF protection and strict Origin validation for state-changing requests. Do not put long-lived refresh tokens in browser localStorage. OPoint independently enforces company membership, branch scope, role and permissions on every business request. The public Otya website must not receive access to company data or become an authentication/authorization shortcut.

This achieves one public website and one public origin while keeping separate product source ownership, worker execution, data, permissions, staging and deployments. A separate repository or product route does not imply a separate public website.

OWeb may call OEnd and OPoint only through narrow service bindings and explicit route allowlists. Never expose private Worker origins, credentials, account APIs or admin routes. OEnd remains authoritative for gateway policy and product service bindings.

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