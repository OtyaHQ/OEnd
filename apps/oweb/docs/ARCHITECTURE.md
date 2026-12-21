# OWeb browser workspace architecture

**Status:** first authenticated browser/BFF milestone implemented and under review. Full business screens, write workflows, customer-owned identity adapters and production deployment are not complete.

## Product role

OWeb is the browser client for Opoint. Opoint remains the system of record and authority for identity-to-company membership, branch permissions, inventory, sales, balances, financial journals, provider actions and audit history. OWeb must not create a second business backend or database.

OWeb is not the public Otya corporate website, a website builder or a shared multi-customer SaaS. The public Otya corporate website stays on the existing OEnd asset route. OHub remains the public developer and partner documentation surface. Native desktop applications are separate deliverables.

## Deployment profiles

### Existing Otya ecosystem profile (`otya_ecosystem`)

The current Otya-operated Opoint environment uses Cloudflare Workers/D1 with OID identity and Opoint business services. The initial OWeb Worker configuration binds privately to the `oid` and `opoint` Workers. It uses Workers service bindings; the browser has no direct OID/Opoint origin.

Do not rename, re-home or migrate production Workers, databases, domains or identity dependencies as part of the OWeb implementation.

### Customer-owned standalone profile (`customer_owned`)

Each standalone customer company installs its own Opoint and OWeb distribution in infrastructure and data services it controls. It owns the host, domain, database, identity issuer, provider accounts, secrets, backups and billing. The standard boundary is one isolated Opoint installation per customer company with that company's branches inside it. There is no shared cross-customer Opoint database.

The current BFF protocol expects an OID-compatible identity service and an Opoint API service. A standalone customer must replace the service names in its private Wrangler deployment configuration with its own identity and Opoint services. A customer-local identity adapter/OIDC federation path, provisioning workflow and installation-specific integration tests are still release gates; selecting `customer_owned` in public display configuration alone does not complete that setup.

## Authentication and session boundary

Browser JavaScript calls same-origin OWeb routes only. The Worker proxies to the private OID and Opoint service bindings.

The current server routes are:

- `GET /api/session`: validates the OID access token, refreshes it when needed, and obtains the signed-in user's Opoint memberships from `GET /v1/me`.
- `POST /api/auth/otp/request`: requests an email sign-in code through OID. It uses a generic response to avoid account enumeration.
- `POST /api/auth/otp/verify`: verifies the email code and optional TOTP or recovery code. Identity tokens are written only to cookies and are not returned to browser JavaScript.
- `POST /api/logout`: revokes the refresh token through OID before clearing cookies.
- Allowlisted read-only Opoint routes: `GET /api/opoint/branches`, `/products`, `/staff` and `/workforce/my-assignments`.

The session cookies are host-only `__Host-` cookies with `Secure`, `HttpOnly`, `Path=/` and `SameSite=Lax`. State-changing POST requests require an exact same-origin `Origin`, JSON content type and a small body limit. Temporary identity refresh failures preserve the existing cookies so a transient outage does not sign a user out. Invalid credentials clear them.

The Worker exposes no arbitrary URL proxy. It does not grant the browser database access or direct access to payment providers. Opoint continues to authorize company membership, branch scope, roles and business operations on every protected request.

## Current implementation boundary

Implemented in this milestone:

- responsive browser-workspace shell and deployment-profile validation;
- Cloudflare Worker BFF with private OID/Opoint service bindings;
- email OTP sign-in and optional TOTP/recovery code forwarding;
- Secure, HttpOnly host-only session cookies;
- access-token verification and refresh handling;
- logout with server-side refresh-token revocation;
- identity and company-membership session response;
- restricted read-only API routes and browser views for branches, products, staff and the user's assignments; each request requires the selected active company and rechecks the verified identity;
- mock-service tests for Origin enforcement, token non-exposure, transient refresh behavior, logout and route allowlisting;
- CI checks for syntax, tests, static assets and a Wrangler Worker dry run.

Not implemented yet:

- complete inventory, sales, finance, reports and workforce screens;
- business write operations and complete end-to-end user journeys;
- cross-company and cross-branch denial tests for every read/write workflow;
- a reviewed refresh-token rotation policy;
- standalone customer identity/OIDC adapter and isolated customer installation acceptance;
- signed release packages, upgrade/rollback lifecycle and backup/restore rehearsal;
- production custom-domain routing and staging rollout.

The authenticated screen currently confirms identity and memberships only. It does not claim to complete business transactions.

## Current files

- `index.html`: browser workspace entry point.
- `oweb.config.js`: public display/profile metadata only.
- `src/config.js`: deployment-profile and display validation.
- `src/main.js`: sign-in and verified membership UI; same-origin requests only.
- `src/worker.mjs`: Cloudflare Worker routing and same-origin BFF.
- `src/server/otya-session.mjs`: cookie, Origin, request-body and OID session logic.
- `src/styles.css`: responsive layout and sign-in styles.
- `wrangler.toml`: private OID/Opoint service bindings and static asset binding.
- `scripts/build.mjs`: deterministic static asset package builder.
- `tests/worker-auth.test.mjs`: authentication and BFF contract tests.
- `.github/workflows/verify.yml`: syntax, tests, static build and Wrangler dry-run checks.

## Release gates

Before OWeb handles live users, complete and verify the business screens and write APIs; branch/company isolation tests; Opoint API compatibility negotiation; customer-owned identity integration; refresh-token rotation policy; accessibility and user-journey tests; signed packages and rollback; and a disposable customer-owned deployment with backup/restore rehearsal.

A green static or Worker dry-run CI result does not make OWeb a production-ready business workspace. Production custom-domain routing and deployment require separate authorization and validation.
