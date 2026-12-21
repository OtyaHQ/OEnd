# Otya product boundaries and Python adoption standard

> **Product ownership correction — 2026-12-01:** OWeb is the customer-installed authenticated Opoint browser workspace for computer users. It is not the Otya corporate website or a shared public site Worker. The public corporate site remains on the existing OEnd asset path until separately reviewed. Standalone Opoint/OWeb customers own their hosts, domains, database and identity; the current Otya profile can continue using OEnd/OID. This update supersedes the older OWeb hostname and Flutter-Web ownership recommendations below. See [OWeb customer-installed workspace](OWEB_CUSTOMER_INSTALLED_WORKSPACE.md).

**Status:** target architecture and phased migration plan. This document does not change deployed Workers, databases, DNS or credentials.

## 1. Core design rule

Separate products by source ownership, runtime identity, data ownership, deployment authority and security boundary. Connect them through versioned APIs, Cloudflare service bindings and explicit events. Do not create a shared database or move product rules into OEnd just because products need to communicate.

A separate repository does not always require another Worker. Keep one runtime per independently secured product/service boundary, and avoid creating Workers for small features. OWeb is a customer-installed Opoint browser distribution, not an additional shared Otya Worker. The corporate website remains on its existing OEnd asset route until separately reviewed.

## 2. Target product and runtime map

| Product / repository | Runtime | Owns | Must not own |
|---|---|---|---|
| OWeb | `oweb` | The single public Otya website and front door, public pages/news/SEO, plus path routing for the private OPoint web app | Identity, staff accounts, admin tools, product databases, business rules or financial records |
| OHub | No Worker required | Public developer/partner documentation, safe examples, public product guidance and release notes | Private source, secrets, operational runbooks or user data |
| OEnd | `oend` | `api.otya.site/v1` gateway, service directory, cross-product integration contracts, webhook intake/routing, event/notification transport, request correlation and platform-level telemetry | Product-specific ledgers, stock, private media, identity passwords/tokens, owner memory or product-specific authorization |
| OID | `oid` | Shared identity, verified email, password/account recovery, OTP, Google linking, sessions, refresh-token rotation, MFA/passkeys, account security and identity audit | Opoint company membership/financial approvals or Omy local media |
| O | `o` | Private owner assistant, owner memory, approved engineering/operations tools, durable jobs and approval records | Public customer chat, product ledgers, Omy local media or direct unapproved production actions |
| OPoint | `opoint` | Company ERP, company/branch membership, staff roles, retail, inventory, POS, cash sessions, provider integrations, ledger, reconciliation and reports | Omy data, global identity secrets or cross-company data |
| Omy Play | `omy` | Optional product API: app config, device registrations, release metadata, diagnostics, feedback, push routing and Together control metadata | Local media library, Private/Vault files, Opoint data or owner operations |
| OBackup | `obackup` | Encrypted backups, restore workflows, retention, integrity verification and recovery evidence | Product business logic or serving as a second operational database |

The organization profile remains in the special public `.github` repository. It is not OHub and is not OWeb.

## 3. What happens to OEnd

OEnd stays. It becomes a smaller, deliberately boring integration and API gateway service.

Its permanent responsibilities are:
- one versioned API entry point at `api.otya.site/v1`;
- validate request shape, size, rate limits and gateway-level abuse controls;
- route an allowlisted product request through a private Cloudflare service binding;
- accept and route signed provider/webhook events to the product that owns the transaction;
- coordinate cross-product notifications and generic delivery adapters;
- maintain platform-level request IDs, event receipts, integration health and non-sensitive telemetry;
- expose a small, safe platform status contract.

OEnd may verify a session with OID, but OID remains the authority for identity. OPoint still decides company membership, branch scope and financial permissions. Omy still decides product-level device and Together permissions. O remains the only owner-AI authority.

OEnd must not:
- read or write OPoint's D1 ledger or Omy's D1 records directly;
- contain OID password, OTP, refresh-token or MFA implementation;
- contain O's private AI reasoning, owner memory or privileged tool implementation;
- contain a second copy of product business rules;
- host the public website or product workspaces after extraction.

Product services should verify the OID identity token or call OID through a private binding. Do not trust user ID, company ID, branch ID or role claims merely because they came through the gateway. The owning API enforces authorization on every request.

## 4. Repository/source separation required

The deployed service names already exist, but some of their source code is still owned by the OEnd repository and its all-service workflow. Separate source ownership without changing deployed Worker names:

1. Move `OEnd/auth-worker/` into a new private `OtyaHQ/OID` repository. OID must own its tests, migrations, release pipeline and `oid` Wrangler configuration.
2. Move `OEnd/ai-worker/` into the existing `OtyaHQ/O` repository under a clearly named `worker/` or `backend/` directory. O already owns the Flutter owner client; it should also own its private worker.
3. Move the `obackup` Worker source/configuration and its recovery-specific release tests from OEnd into a dedicated private `OtyaHQ/OBackup` repository. Keep backup access read-only and scoped to each source product's backup/export contract.
4. Keep OEnd's own gateway source and its own D1 schema in OEnd.
5. Keep OPoint and Omy service source in their existing product repositories.
6. Resolve the existing public OWeb/OHub naming conflict before creating a fresh OWeb website source repository, as documented in `OWEB_WORKER_EXTRACTION.md`.

The existing OEnd deployment workflow currently validates and deploys several services from one repository, including `auth-worker/` and `ai-worker/`, and clones OPoint and Omy source during the same release. This is a coordination bottleneck. After extraction, each private repository owns its own tests, preview, deployment approval and rollback. OEnd may retain a lightweight, credential-free release manifest that records deployed commit SHAs and compatibility versions; it must not deploy other products' source.

Do not rename deployed Worker scripts solely to match source paths. Existing service bindings and Worker identities remain stable during repository migration.

## 5. Python on every product: what that means

Python is the default language for new server-side product rules, REST APIs, service integrations, validation, automation and operational tooling. It is not the language for the Flutter UI or the Next.js website UI.

| Surface | Correct implementation language |
|---|---|
| OWeb public UI | TypeScript / React / Next.js; Python for quality/content tooling and any separate backend service |
| OEnd gateway and new platform APIs | Python Worker |
| OID identity backend | Python Worker target; keep current implementation until compatibility/security migration passes |
| O owner backend and AI orchestration | Python Worker; Flutter/Dart owner Android UI |
| OPoint business API | Python Worker; Flutter/Dart Android and web portal |
| Omy product API | Python Worker; Flutter/Dart Android app and Kotlin platform integration |
| OBackup | Python Worker and Python recovery/verification tools |
| OHub and `.github` | Markdown/YAML with Python documentation/quality checks where useful |

Do not put authoritative business rules in Dart or browser code. Flutter and React clients render state, validate simple input for usability and call the owning API. The API validates identity, authorization, financial rules and persistence.

## 6. Standard Python Worker stack

For new or migrated Cloudflare backend services:
- Python 3.13-compatible project managed with `uv` and `pyproject.toml`;
- `pywrangler` for local development and deployment;
- FastAPI and Pydantic where a structured REST API materially helps; a small WorkerEntrypoint is preferable for a tiny adapter;
- typed request/response schemas and generated OpenAPI contracts;
- D1 bindings for product-owned relational data, R2 for private objects, KV for cache/configuration, Queues for asynchronous delivery, Durable Objects for stateful real-time coordination and Workflows for durable multi-step operations;
- standard-library tests or pytest, Ruff, type checking, dependency review and contract tests in CI;
- secrets stored in Cloudflare Secrets Store/Worker secrets, never in source or a client bundle.

Cloudflare executes Python Workers in Pyodide/WebAssembly and exposes Workers APIs through its Python FFI. Use asynchronous request handling; `threading` and `multiprocessing` are not functional in this runtime. Use Queues, Workflows or Durable Objects for background coordination rather than Python background threads. Package support must be checked before adopting a dependency.

Do not adopt an ORM or database driver without confirming it works in the Python Workers runtime. Use supported D1 bindings with parameterized SQL or a verified compatible library. Never use floating point for financial values; OPoint stores UGX as integer whole-shilling amounts.

## 7. Migration order: preserve service contracts

A full rewrite of every deployed Worker in one release is not acceptable. Preserve the existing Worker names, public API contracts and product data.

1. Establish OpenAPI schemas, error envelopes, auth requirements, idempotency rules and contract tests for each product.
2. Start OPoint Python API work in an isolated staging Worker and synthetic D1 database. Port one bounded domain at a time. Prove ledger invariants, tenant isolation, provider callback verification, idempotency and failure/retry behavior before any production write cutover.
3. Migrate Omy's optional REST backend in staging. Keep media playback and local features entirely in Flutter/Dart/Kotlin. Compare the Python Worker against the current API contract before switching.
4. Move O's Worker source into the O repository and migrate its orchestration/tool modules to Python in controlled slices. Keep approval, owner-only policy and audit tests mandatory.
5. Migrate OEnd's gateway to Python after the website and product API extractions, when it is a small routing service rather than a combined application router.
6. Extract OID source into its own repository, then migrate identity functionality only after independent security review and full session/OTP/MFA/refresh-token compatibility tests. Keep the current OID production Worker in place until this gate passes.
7. Move OBackup source ownership into OBackup and validate backup/restore evidence with disposable recovery targets before changing production schedules.

For each migration, run both implementations against the same non-production contract suite. Shadow reads may compare results; never dual-write financial records. Keep the original Worker revision available for rollback until the new implementation is verified.

## 8. OPoint Android and web portal

The OPoint main branch currently contains no Flutter/Dart mobile project. It contains two web application structures: a root Next.js app and a separate Vite/Vinext `dashboard/`. The current workforce portal pull request is still a draft and its staging resources have not been provisioned. Do not treat either web project as a live, accepted production portal.

Updated browser-client direction (2026-12-01): OWeb is the canonical independently installable Opoint browser workspace. Audit the existing OPoint Flutter Web screens, domain layer and API client; reuse or extract compatible components/contracts into OWeb rather than maintaining two competing browser clients. Keep the Android Flutter application as a separate mobile channel. The native Windows/macOS/Linux desktop executable is a further separate deliverable. OWeb uses Opoint APIs and a customer-local BFF/session in standalone installations; it does not access the database directly.

### One corporate website, separate product subdomains

There is one Otya corporate website at `https://otya.site`. Product applications may have dedicated subdomains because they have different audiences, application lifecycles, session boundaries and security requirements. A product subdomain is an application origin, not a second corporate marketing website.

| Hostname | Owner / runtime | Experience and access |
|---|---|---|
| `otya.site`, `www.otya.site` | OEnd / `oend` (current asset route) | Existing public corporate website; keep on its current route pending a separate corporate-site decision |
| Customer-selected workspace host | Customer-installed OWeb + that customer's Opoint API | Standalone Opoint browser workspace; local identity/session and Opoint company/branch authorization. No mandatory OEnd/OID dependency |
| Omy Play host | Separate Omy-owned route decision | Not part of OWeb's Opoint workspace distribution; preserve and verify existing Omy route ownership independently |
| `space.otya.site` | OEnd / account surfaces | Otya Account, devices, security settings and authorised account controls |
| `api.otya.site` | OEnd / `oend` | Versioned public API gateway for mobile clients and approved integrations; product Workers remain private |
| `docs.otya.site`, `status.otya.site` | OHub / OWeb after the repository and hostname migration | Public developer documentation and service status |
| `o.otya.site` | O / `o`, only after its owner UI route is ready | Private owner workspace; protect with Cloudflare Access and owner-level application authorization |

Keep the existing public `otya.site/opoint` redirect to `/shop`; it is a physical-shop compatibility route, not the company workspace. Do not repurpose it. Do not add public hostnames for OID or OBackup: OID is reached through the approved identity/API flows and OBackup has no public user interface.

### OPoint company identity and hosting

OPoint is a private, single-company installation for Otya. A public Otya ID (including for Omy Play) does not grant OPoint company access. Only the provisioned owner and explicitly enrolled staff may access the company; no public tenant registration. When the planned browser ingress is released, a user reaches the workspace at `opoint.otya.site`, signs in with OID, and then OPoint checks active company membership and branch/role permissions. A user with no active membership must see a controlled onboarding/invitation state, never another company's data.

Do not put Cloudflare Access in front of the normal OPoint staff portal: OPoint serves external customers' staff who are not members of the Otya Cloudflare account. Use OID plus OPoint's own server-side tenant authorization. Cloudflare WAF/rate controls may protect the edge, but must not replace product authorization or accidentally block legitimate provider callbacks/mobile clients.

The Flutter Web application is built and owned by the OPoint repository alongside Android. OPoint owns the static web build, application UI, Python business API, D1/R2 data, company membership and financial permission logic. The browser app and its static assets are served at `opoint.otya.site`; route browser session/API calls through the OEnd gateway using a same-origin BFF and a hostname-specific session. OEnd owns the gateway/session edge only; it must not copy OPoint UI or business rules.

Keep the existing `opoint` Worker private on `workers.dev`. The app hostname is attached only after the OPoint Worker can safely serve its static assets and the OEnd gateway has a tested host-specific BFF route. The exact Custom Domain attachment and service-binding route must be staged and smoke-tested before live DNS changes. Do not expose raw OPoint API paths directly merely to make the Flutter app load.

Browser sessions for `opoint.otya.site` must be host-only, Secure, HttpOnly and SameSite; avoid sharing refresh cookies across every `*.otya.site` application. Use CSRF tokens and exact Origin validation on mutations. OID remains the identity authority. OPoint independently checks company, branch, role and permission scope for every business request. Android continues to use OID-issued tokens in platform secure storage.

### Omy public consumer identity and hosting

Omy Play is a consumer product, not a company staff portal. Public users can register and sign in to their own Otya/Omy account. They do not need an OPoint company invitation or membership. Omy's optional connected functions may require sign-in, but local media scanning, local search, playback, queues, subtitles, equalizer, Private/Vault, nearby Send and on-device storage must continue to work when signed out and offline.

Use `omy.otya.site` as the public Omy consumer entry and future web companion origin, not as a way to expose the private `omy` API Worker. Keep the native Flutter Android app as the main Omy experience; its current email/password registration/login and secure token storage are the starting behavior to preserve. A browser companion can be added only for functions that are useful and safe in a browser. Do not attempt to upload or stream the user's local media library or Private/Vault files to make a web portal look equivalent to Android.

OWeb may serve the public Omy entry page at `omy.otya.site` initially. When a real Omy-owned browser client is ready, deploy its static build from the Omy repository through the existing Omy/OWeb service boundary without adding a Worker solely for a landing page. Omy's backend remains private and is reached through the approved OEnd API routes. Omy browser sessions, if added, must have their own host-only cookies and explicit OID client policy.

Telegram remains outbound announcements, posts, release updates, event notifications and operational notifications only. It is never an Omy or OPoint sign-in option, OTP transport, account-linking method or recovery method.

### Shared OID does not mean shared product permissions

OID is the shared identity authority for both products. Omy owns consumer-profile and connected-device permissions. OPoint owns organization membership, branch access, employee role and financial permissions. An Omy account is not an OPoint employee account; an OPoint invitation does not grant access to Omy private features. Both products independently enforce their own authorization on every request.

Create a single Flutter project in OPoint (for example `apps/client/`) with platform-aware shells:
- Android shell: fast staff workflows, barcode/camera/device features, secure local token storage and push notifications;
- Web shell: desktop navigation, dense tables, keyboard operation, reports and management views;
- shared Dart feature modules, models, validation, repositories and generated API client.

Use a feature-first architecture: presentation (Views/ViewModels), domain/use-cases only for genuinely complex workflows, and data (Repositories/Services). Keep widgets lean and use immutable state. Add golden, accessibility, mobile integration and browser end-to-end tests.

The current root Next.js and Vinext dashboard become migration references. Do not delete them until the Flutter portal has feature parity, role/branch authorization checks, browser acceptance, responsive tests and a safe route/session migration. Then retain only one canonical portal implementation.

Both clients call the same OPoint Python API. Generate a Dart client from the OpenAPI contract for Flutter; generate any required TypeScript client only for transitional tools. Do not duplicate financial rules in Dart or web code.

Android uses OID-issued tokens stored in Android Keystore-backed secure storage. The browser uses secure, HttpOnly session cookies through a same-origin/BFF boundary, CSRF protection and strict origin checks; do not store long-lived refresh tokens in localStorage. OPoint derives company, branch, role and permission scope from the server on every request.

Offline support:
- cache approved catalog/configuration and read-only data with freshness indicators;
- allow draft sales, counts and notes to queue locally with client-generated idempotency keys;
- show offline records as **pending sync**, not posted or paid;
- do not process mobile-money, bill payments, provider float movements, refunds or approvals offline;
- reconcile each pending item with server stock, role, branch and ledger state before marking it complete;
- surface conflicts for a human to resolve; never silently overwrite financial state.

## 9. Omy Play Flutter and Python boundary

Omy remains local-first. Flutter/Dart and Android Kotlin own local library scanning, permissions, playback, queues, subtitles, equalizer, Private/Vault, local search, nearby Send and on-device storage. None of these capabilities may depend on Python, Cloudflare, Firebase or AI.

The Python Omy Worker owns only optional connected features: remote configuration, theme catalogue, device registration, release metadata, diagnostics, feedback, notification routing and Together room/control metadata. It never receives the raw media library or Private/Vault contents.

Refactor Omy Flutter feature-first around views/view-models, repositories and platform services. Split the existing large screens and services into cohesive units; put media-engine and Android lifecycle behavior behind narrow interfaces. Keep Kotlin platform code in Kotlin and expose typed Flutter platform-channel contracts; do not attempt to port media codecs, Android services or native playback to Python.

Priorities:
1. reliability and startup/memory/battery profiling on real Android devices;
2. playback/background audio/video lifecycle, audio focus, headset/media controls and notification recovery;
3. media scanning performance, pagination and permission recovery on modern Android;
4. safe file operations, Private/Vault encryption boundaries and recovery tests;
5. nearby transfer integrity, resumable transfer and local-network security;
6. Together as an optional service with reconnection/host-state tests;
7. Python backend contract parity and isolated staging deployment.

## 10. Data, security and event rules

- One authoritative database per product. OID identity data, OPoint financial/business data, Omy connected-service data, O owner memory and OEnd integration receipts remain isolated.
- No cross-product direct database writes.
- Private service bindings are the default for Worker-to-Worker traffic; do not expose product API Workers on public `workers.dev` hostnames.
- OEnd is a gateway, not an authorization shortcut. Each owning product re-checks identity, role, scope and current state.
- Money-moving requests use server-side idempotency, atomic state changes, append-only double-entry journal entries, signed provider webhooks and reconciliation.
- Product events use versioned schemas and idempotency keys. A notification is a hint; clients fetch authoritative state from the owning API.
- Omy local media and Private/Vault data never enter shared telemetry, owner AI or OEnd.
- Telegram is outbound communications only: announcements, posts, releases, events and operational notifications. It is not sign-in, OTP, account linking or recovery.
- Use per-product rate limits, audit trails, data retention, encrypted backups and rehearsed restores.

## 11. Deployment and credentials

Each runtime repository owns build/test/security checks and its release approval. Use Cloudflare Workers Builds where the Python/Next.js build command is supported and preview/rollback behavior has been tested; Cloudflare's Git integration can deploy from a connected GitHub repository. Otherwise, keep GitHub Actions deployment with short-lived, least-privilege credentials and no production secrets in source.

Keep application/provider secrets in Cloudflare Worker secrets or Secrets Store. GitHub Actions should hold only the minimum deployment credentials required when a native Cloudflare build is not used. OEnd does not need a copy of other products' provider credentials to coordinate a release.

A release manifest records repository, commit SHA, API contract version, Worker version, schema migration version and deployment outcome. Deploy only the selected product after its own checks pass; do not couple every product release to a single OEnd release.

## 12. Completion gates

The architecture is not complete until:
- each product has one authoritative source repository and owner;
- each deployed Worker has one clear source/deployment owner;
- OID, O, OPoint and Omy have independent service contracts and private data stores;
- OEnd is reduced to the gateway/integration responsibilities above;
- OPoint Android and portal share one Flutter project and pass offline/financial safety acceptance;
- Omy keeps core media offline-first and its Python service passes API parity;
- each Python Worker passes package/runtime compatibility, security, latency and recovery tests;
- deployments and rollback can be performed per product without deploying unrelated products;
- no live domains, production data, credentials or Worker bindings are moved until the staging and recovery gates pass.
