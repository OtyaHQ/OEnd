# Otya architecture and operations source of truth

**Architecture decisions reviewed:** 2026-12-30
**Purpose:** One navigation point for product ownership, client access, runtime architecture, identity, website delivery and operational controls.

This index is the authoritative entry point for Otya architecture documentation. It reduces conflicting plans by assigning one document to each decision area. It is not a production-readiness certificate. Live inventory evidence must be refreshed and dated separately.

> **Current direction — 2026-12-25:** [One Otya brand and consolidation target](OTYA_SINGLE_BRAND_AND_CONSOLIDATION.md) supersedes previous product naming and repository-count targets. Only Otya (public customers) and Atlas (private company operations) are application products. O is internal owner intelligence, with a separately authorized Atlas owner entry point as the migration target. Omy Play is being retired safely. Historical runtime and repository identifiers remain until cutover gates pass. Earlier snapshots below are retained for migration context.

## 1. Core decisions

1. Atlas Web (historical implementation name OWeb) is the private staff and management website, using OID identity and OPoint company/branch permissions.
2. OEnd owns the versioned gateway and shared integrations; its repository also hosts the corporate site, Space, OID, O, OWeb, OHub and OBackup sources.
3. Browser clients use a same-origin BFF; native apps use the versioned public gateway. No client directly accesses databases or payment providers.
4. Maintain one public API with product route groups; retain installed-client compatibility aliases until verified safe to retire.
5. One identity, separate product permissions. Otya customer registration cannot grant access to company or owner operations.
6. Retain independent service runtimes and data stores. Repository count is not a reason to merge security boundaries.
7. Otya Client (`apps/otya-client`) is the customer application; the public corporate website provides information, support and approved downloads. OHub is documentation. Retired public media routes are excluded from v1.0.0; account support and historical recovery records remain protected.
8. Production changes require targeted tests, recovery and post-change verification.


## 2. Canonical document ownership

| Decision area | Canonical document | What it owns |
|---|---|---|
| Current canonical display names, branding, source and compatibility identifiers | [Ecosystem naming standard](ECOSYSTEM_NAMING_STANDARD.md) | Two application products and one naming registry; historical names and resource IDs remain distinct |
| Customer push configuration and secret custody | [Otya Client Firebase setup](../operations/OTYA_CLIENT_FIREBASE_SETUP.md) | Dedicated environment/project and server-only credentials, disabled until release gates |
| Public API versions, authentication, compatibility, errors and client contracts | [Public API contract](PUBLIC_API_CONTRACT.md) | Single public gateway, route ownership, request rules and OpenAPI completion gates |
| Uganda payment and messaging provider egress | [Uganda payment connector](UG_PAYMENT_CONNECTOR.md) | EC2 egress boundary, static IP, Cloudflare Tunnel, provider adapters and financial safety gates |
| Product and service boundaries; source ownership; Python adoption | [Product boundaries and Python adoption standard](PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md) | Product responsibilities, data ownership, runtime boundaries, repository ownership and language migration rules |
| OWeb private company browser workspace | [OWeb workspace (historical filename)](OWEB_CUSTOMER_INSTALLED_WORKSPACE.md) | Opoint browser client, company session/API boundary, reuse of Flutter Web components and separation from the corporate website |
| Cloudflare services, hostname routing and Worker topology | [Cloudflare platform map](CLOUDFLARE_PLATFORM_MAP.md) | Host ownership, internal bindings and platform capability choices |
| Product benchmarks and acceptance | [Product quality standard](PRODUCT_QUALITY_STANDARD.md) | Company product quality, real journeys, operational and release gates |
| Otya ecosystem engineering priorities | [Ecosystem engineering improvement roadmap](ECOSYSTEM_ENGINEERING_ROADMAP.md) | Shared identity, API contracts, branding, reliability, O, MCP, recovery and release gates |
| Branded apps, shared Otya ID sign-in and product authorization | [Branded apps and shared identity](BRANDED_APPS_AND_SHARED_IDENTITY.md) | First-party app branding, OID sign-in, app registry, PKCE, session boundaries and product-owned permissions |
| Person identity, product profiles and social channels | [Identity, products and official channels](IDENTITY_PRODUCTS_AND_SOCIAL_CHANNELS.md) | OID, account IDs, product-specific sign-in and Telegram communications-only policy |
| Current public-safe runtime inventory | [Platform runtime registry](platform-runtime-registry.json) | Names and non-sensitive resource relationships |
| Operational resource names and migration discipline | [Resource naming and migration](../operations/RESOURCE_NAMING_AND_MIGRATION.md) | Naming, compatibility and cleanup rules |
| Latest live security evidence | [Production security baseline](../operations/production-security-baseline.md) | Dated assessment of live security and verification findings |
| Telegram use and production implementation record | [Telegram communications-only policy](../security/TELEGRAM_COMMUNICATIONS_ONLY.md) | Allowed outbound use and prohibited identity/recovery use |
| Shared email, SMS, push and Telegram identity; consent, templates and delivery controls | [Otya Communications Standard](COMMUNICATIONS_STANDARD.md) | Common sender identity, product channel boundaries, message categories and release gates |

| Cross-repository product status, open integration risks and delivery priorities | [Ecosystem deep audit — 15 December 2026](ECOSYSTEM_DEEP_AUDIT_2026-12-15.md) | Source-backed snapshot across OEnd/OID, O, Omy, Opoint, OWeb, OHub and Otya Engine; not a production-readiness certificate |

A document outside its assigned area may link to a decision but should not define a competing version of that decision. When a document conflicts with this index, update the canonical owner document and then correct stale references.

## 3. Client access contract

The public API gateway and route compatibility rules are specified in [Public API contract](PUBLIC_API_CONTRACT.md).

### Browser applications

~~~text
Browser
  -> same-origin OWeb route
  -> OWeb server-side BFF
  -> private OWeb-to-OEnd Service Binding
  -> OEnd gateway / shared service
  -> private product or identity Service Binding
  -> owning service data store
~~~

### Native mobile applications

~~~text
Native app
  -> https://api.otya.site/v1/*
  -> OEnd public API gateway
  -> private service binding
  -> Otya ID / Atlas API / approved capability
~~~

## 4. Runtime model

The 29 December runtime registry and 30 December direct Worker/D1 binding recheck record five production Workers and four staging Workers. OID, OEnd, O, Atlas API and OBackup are the production runtime boundaries. Atlas Web staging uses separate API, identity and databases; Quickteller staging ingress remains gated. All eight databases have direct active or historical backup bindings. No standalone retired media Worker remains. The six OEnd production hostnames remain on the current asset path; the EC2 provider connector is a separate process, not a new public API.n Workers (including the retired Omy compatibility Worker) and four staging Workers. The active production release target is Otya ID, O, OEnd, Atlas API and OBackup; Omy is excluded. Atlas Web staging already uses its isolated Worker and staging identity/API bindings. See the dated [runtime registry](platform-runtime-registry.json) for observed bindings, which must be rechecked after deployment. The corporate public site remains on the current OEnd asset path. The EC2 provider connector is a separate server process, not a new public API.

A separate source repository is not automatically another Worker. A Worker is justified by a distinct security, scaling or release boundary.

## 5. Central management without a central data pool

Centralize API schemas, generated clients, error envelopes, request IDs, authentication patterns, dynamic content, notification orchestration, logging, metrics, runbooks and reusable GitHub workflows.

Keep identity credentials in OID; company/financial ledgers in Opoint; legacy core and identity databases are recovery-only; privileged owner memory in O; backups and recovery controls in OBackup; and provider execution state in the private EC2 connector database. Central governance does not mean unrestricted cross-service database access.

## 6. Current state and open gates

For the latest read-only Cloudflare and browser-client comparison, see the [21 December web surface consolidation review](WEB_SURFACE_CONSOLIDATION_REVIEW_2026-12-21.md). It is a recommendation, not approval to move routes or merge public and private origins. The current topology and its separately dated verification scope are recorded in the runtime registry. The earlier evidence below is retained only as a historical snapshot, not current provisioning instructions.

As last checked on 2026-11-25:

- Six Workers are deployed; no OWeb Worker is deployed yet.
- OWeb has an initial customer browser-workspace shell, but no live Opoint session/API integration or deployed customer site.
- OEnd's canonical Omy gateway code is merged but not deployed; the direct Cloudflare Omy route still requires a controlled migration.
- OEnd continues to host website application code and legacy unversioned routes.
- The Opoint dashboard's production deployment and hostname acceptance are incomplete.
- The Uganda payment connector foundation exists under services/ug-payment-connector/. No AWS resources, Elastic IP, provider adapter, provider credentials or live money movement have been provisioned or enabled by this source change.

These are evidence snapshots, not desired end state. Refresh them after each accepted production migration.

## 7. Required sequence

1. Complete OWeb's Opoint API/session boundary and the one canonical browser UI, reusing/extracting Flutter Web components where appropriate.
2. Test OPoint's company-only permissions, staff workflows and financial controls.
3. Validate the OWeb/OEnd/OID browser path; retain existing hostnames and routes until its own staging/rollback acceptance.
4. Keep the public corporate website on its current OEnd route until a separate source/runtime decision and migration plan are approved.
5. Complete the EC2 connector's provider acceptance, OEnd signing and private Cloudflare path independently; keep live provider flags off until reconciliation passes.
6. Retire legacy routes or databases only after no-reference evidence, portable backups and restore rehearsal.

No production DNS, route, Worker, database, secret, provider, EC2, Elastic IP or payment setting is modified by this document.
