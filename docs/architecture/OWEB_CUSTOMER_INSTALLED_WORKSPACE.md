# Historical OWeb customer-installed Opoint browser workspace

> **Superseded product scope (2026-12-21):** The current Otya company-only decision restricts OPoint and OWeb to the Otya company and its authorized staff. Omy Play is the public application. Standalone customer distribution in this historical plan is not a production objective. Keep the existing Otya OID integration and company/branch authorization. See [product boundaries](PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md).

**Status:** accepted product direction (2026-12-01); implementation and migration are incomplete.  
**Authority:** this document supersedes the earlier proposal that assigned OWeb ownership of the public corporate `otya.site` website.

## Product definition

OWeb is the browser-based workspace that people use to access their Opoint business application from computers and other browser-enabled devices. It is a separate, customer-installable product distribution built on Otya Engine.

OWeb is not:
- the public Otya corporate/marketing website;
- a generic content-management website builder;
- an Opoint business backend or separate database;
- a native Windows/macOS/Linux desktop executable;
- an Otya-hosted shared multi-company portal.

Opoint remains the business application and server-side authority. OWeb is the browser client. The Opoint Android client is a separate mobile client. A native desktop app is separately tracked in OPoint issue #186.

## Customer-owned deployment

Each customer company installs its own Opoint and OWeb distributions in infrastructure and data services it controls. The customer owns the domain, hosting bill, database, identity configuration, provider accounts, secrets and backups.

OWeb connects only to the associated customer Opoint API and secure browser-session boundary. It never connects to the primary business database, stores financial rules or bypasses company membership, branch scope, roles or action-level authorization.

The standalone customer profile must operate without mandatory OEnd, Otya ID or any Otya-hosted central service. Customer-local identity/session handling is the default; optional OIDC federation is allowed. Opoint remains responsible for business membership and authorization regardless of identity provider.

## Existing Otya ecosystem profile

The current Otya-operated Opoint environment is a separate compatibility profile. It currently uses the existing Opoint Worker, D1 and the OEnd/OID gateway/session services. Keep this profile and the current production hostnames/resources intact until a separately tested migration is approved.

For the existing Otya profile, OEnd remains the public API gateway and browser BFF/session edge. The host-only Opoint session work (including the existing OEnd session PR) is scoped to that environment; it must not be mistaken for the required customer-local session implementation in standalone deployments.

No DNS route, Worker, service binding, cookie policy, D1 database, identity service or production secret is changed by this decision.

## Relationship to the existing Flutter client

The Opoint repository currently contains a Flutter project with Android and Web targets. The Android client is a distinct mobile channel. Its browser build is currently blocked pending the secure browser session/BFF.

OWeb is intended to become the separately packaged browser workspace. Do not copy the Flutter Web UI wholesale or create a second competing browser application. Audit its screens, domain models, API clients and reusable presentation components. Decide whether to extract reusable pieces into OWeb or use the existing Web target only as a temporary migration reference.

There must be one canonical browser workspace and one versioned Opoint API/session contract. Only retire the Flutter Web target after OWeb has feature parity for accepted web workflows, secure session tests and customer installation acceptance. Preserve the Android app.

## API and authorization contract

- OWeb uses versioned Opoint API endpoints over HTTPS.
- Browser calls use a same-origin customer-hosted BFF/session boundary by default.
- Session cookies are host-only, Secure, HttpOnly and use a reviewed SameSite policy.
- Mutating requests require CSRF protection and exact Origin validation.
- Session expiry, rotation, logout and revocation are explicit and tested.
- Browser bundles contain no database passwords, service tokens, private API keys, payment credentials or long-lived bearer refresh tokens.
- Opoint re-resolves company membership, branch permissions, user role and current business state on every protected operation.
- Financial state, stock, transaction status and balances remain server-authoritative.
- OWeb is a presentation/client layer. It does not post financial entries, talk directly to payment providers or use browser-supplied permissions as authority.

## Public corporate website

The corporate website at `otya.site` is separate from the OWeb Opoint browser workspace. The earlier proposal to move `otya.site`, `www.otya.site`, `docs.otya.site` and `status.otya.site` into the OWeb repository/Worker is superseded.

Keep all current corporate website routes and their existing owner unchanged while a separate corporate-site source/runtime decision is prepared. Do not move public website code into the OWeb customer workspace. Keep OHub as the public developer documentation repository.

## Migration sequence

1. Keep the current Otya ecosystem Opoint host, OEnd gateway, OID and D1 resources unchanged.
2. Complete the OWeb browser-workspace source and versioned distribution descriptor.
3. Define the standalone Opoint API contract, local identity model and customer-hosted session/BFF behavior.
4. Audit the existing Flutter Web target. Choose the reuse/extraction strategy and make OWeb the one canonical browser client.
5. Complete database adapter support and Opoint package install for a disposable customer environment.
6. Install OWeb beside that Opoint instance; verify that each customer gets its own domain, API, identity, database and provider secrets.
7. Test authentication, CSRF/Origin, company/branch isolation, financial authorization, upgrades, backups and restore.
8. Only after staging and recovery acceptance, decide whether the existing Otya ecosystem profile can migrate from the current Flutter Web bundle to OWeb.
9. Plan the corporate `otya.site` website separately; do not reuse OWeb as its source repository or Worker.

## Acceptance checks

- Two customer installations have separate databases, credentials, identity issuers, provider connections and domains.
- OWeb works without a required central Otya account or Otya-hosted API.
- OWeb cannot access the primary database and cannot bypass Opoint authorization.
- User/branch/role isolation and all sensitive actions are tested on the Opoint server.
- No customer database or provider credentials are shipped to browser bundles.
- The existing Otya ecosystem production profile is unchanged until its own migration gates pass.
- A user gets one supported Opoint browser workspace, not two competing browser products.
