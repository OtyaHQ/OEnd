# OWeb and Opoint browser workspace

OWeb is the browser client for Opoint. It is not the public corporate website and is not a second business backend.

## Single company-only deployment profile

`otya_ecosystem` uses existing OID and Opoint API through private service bindings in Otya-operated Cloudflare/D1. The retired `customer_owned` profile is not supported. OWeb is not a shared cross-customer tenant pool. Opoint owns company membership, branch permissions, financial records and audit history.

## Product boundaries

- OWeb: browser UI and same-origin BFF/session boundary.
- Opoint: business API, authorization, data persistence, financial invariants and provider execution.
- Opoint Android: native mobile client for the same Opoint installation.
- OEnd/OID: shared gateway and identity for the Otya company-only deployment.
- OHub: public developer and partner documentation.
- Otya corporate website: stays on the current OEnd asset route.
- Otya operator console: separate management/security domain, not the Opoint user workspace.

## Authentication and provider boundaries

OWeb browser code calls same-origin routes only. The Worker BFF handles OTP sign-in, session verification and refresh, logout/revocation and the Opoint membership lookup. Tokens stay in host-only `Secure`, `HttpOnly`, `SameSite=Lax` cookies. State-changing requests require an exact same-origin Origin and JSON content type.

The initial BFF exposes read-only Opoint routes for branches, products, staff and the signed-in user's assignments. These routes use a server-side bearer token; the browser never receives it. The route allowlist prevents arbitrary upstream proxying. Opoint still enforces company membership, branch scope and role permissions.

No customer Cloudflare credentials, database URL, provider token, password or service-account key is stored in public config or browser storage.

## Current implementation state

The first authenticated BFF milestone now includes:
- OWeb Worker with private `OID` and `OPOINT_API` service bindings;
- email OTP and optional TOTP/recovery-code verification;
- Secure/HttpOnly host-only session cookies;
- access verification, refresh handling and server-side refresh-token revocation on logout;
- verified identity and company-membership display;
- restricted read-only Opoint routes for branches, products, staff and personal assignments;
- mock-service tests for Origin enforcement, token non-exposure, transient refresh behavior and API route allowlisting.

The current UI confirms identity and company membership and provides scoped read-only views for branches, product catalog, staff directory and personal assignments. It does not yet provide full inventory, sales, finance or workforce screens, and it does not issue business writes.

## Release gates

Before OWeb handles live business operations, complete the business screens and write APIs, cross-company/cross-branch denial tests, API compatibility negotiation, a reviewed refresh-token rotation policy, signed internal release packages, update/rollback lifecycle and backup/restore rehearsal.

The Wrangler CI dry-run validates the Worker bundle only. It does not create Cloudflare resources, configure a production domain or deploy the application.
