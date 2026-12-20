# Otya architecture and operations source of truth

**Reviewed:** 2026-11-25  
**Purpose:** One navigation point for product ownership, client access, runtime architecture, identity, website delivery and operational controls.

This index is the authoritative entry point for Otya architecture documentation. It reduces conflicting plans by assigning one document to each decision area. It is not a production-readiness certificate. Live inventory evidence must be refreshed and dated separately.

> **Product boundary decision update — 2026-12-01:** OWeb is the customer-installed, authenticated Opoint browser workspace for computer users, not the public Otya corporate website. The corporate website remains on its existing OEnd asset route until a separate corporate-site project is approved. The current Otya-operated Opoint profile may use OEnd/OID; standalone customer Opoint/OWeb installations must work in customer-owned infrastructure without mandatory OEnd/Otya ID. This update supersedes older OWeb website-extraction and Flutter-Web ownership statements below. See [OWeb customer-installed workspace](OWEB_CUSTOMER_INSTALLED_WORKSPACE.md).

## 1. Core decisions

1. **OWeb owns the Opoint browser workspace.** It is a separately installable browser client for a customer-owned Opoint installation. It is not the public corporate website or a shared Otya-hosted portal. The current OWeb repository now contains an initial static workspace shell; authentication/API integration remains incomplete.
2. **OEnd owns the backend gateway.** OEnd is backend-only after website extraction. It owns the single public API hostname api.otya.site, versioned API contracts, private service routing, approved provider/webhook ingress, notifications and shared integration services.
3. **Web and mobile access differ.** Browser code calls same-origin OWeb routes. For the Otya ecosystem profile, OWeb may call OEnd privately through a Service Binding; for standalone deployments, its BFF calls the customer's Opoint API. Native Otya apps use the OEnd public API; standalone apps use their customer's configured Opoint endpoint. No browser or mobile client calls a business database or provider directly.
4. **One public API, route groups by product.** Keep one OpenAPI contract under /v1; avoid a public hostname or independently deployed API for each screen, function, product or provider. The canonical Omy route is /v1/omy/*; legacy aliases stay until app-version evidence supports removal.
5. **One person identity, product-owned permissions.** OID is the person identity authority. Opoint and Omy grant their own permissions and own their own data. A valid login does not automatically authorize a product operation.
6. **Keep independent security boundaries.** OID, O, Opoint, Omy and OBackup remain separate product/service runtimes. Do not merge them just to achieve a numerical Worker target. OWeb is an independently installable Opoint browser distribution; it is not an additional shared Otya Worker or corporate-site runtime by this decision.
7. **Business content is served by the owning product.** OWeb renders Opoint data through Opoint's versioned API and server-side authorization. The public corporate Otya website remains separate and on its current OEnd asset route until it has its own reviewed source/runtime plan.
8. **Production changes are gated.** Source merge is not deployment. DNS, routes, migrations, secret changes, provider activation and destructive cleanup require reviewed evidence, explicit approval, recovery and post-change verification.

## 2. Canonical document ownership

| Decision area | Canonical document | What it owns |
|---|---|---|
| Public API versions, authentication, compatibility, errors and client contracts | [Public API contract](PUBLIC_API_CONTRACT.md) | Single public gateway, route ownership, request rules and OpenAPI completion gates |
| Uganda payment and messaging provider egress | [Uganda payment connector](UG_PAYMENT_CONNECTOR.md) | EC2 egress boundary, static IP, Cloudflare Tunnel, provider adapters and financial safety gates |
| Product and service boundaries; source ownership; Python adoption | [Product boundaries and Python adoption standard](PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md) | Product responsibilities, data ownership, runtime boundaries, repository ownership and language migration rules |
| OWeb browser workspace and customer-owned deployment | [OWeb customer-installed workspace](OWEB_CUSTOMER_INSTALLED_WORKSPACE.md) | Opoint browser client, customer-local session/API boundary, reuse of Flutter Web components and separation from the corporate website |
| Cloudflare services, hostname routing and Worker topology | [Cloudflare platform map](CLOUDFLARE_PLATFORM_MAP.md) | Host ownership, internal bindings and platform capability choices |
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
  -> OID / OMY / OPOINT / approved capability
~~~

## 4. Runtime model

The existing six product/service Workers remain the current runtime baseline: O, OBackup, OEnd, OID, Omy and Opoint. The old target to add a shared OWeb corporate-site Worker is superseded. The current OWeb product is customer-installed in each customer's environment; there is no new global OWeb Worker in the Otya Cloudflare account from this decision. The corporate public site remains on the current OEnd asset path. The EC2 provider connector is a separate server process, not a new public API.

A separate source repository is not automatically another Worker. A Worker is justified by a distinct security, scaling or release boundary.

## 5. Central management without a central data pool

Centralize API schemas, generated clients, error envelopes, request IDs, authentication patterns, dynamic content, notification orchestration, logging, metrics, runbooks and reusable GitHub workflows.

Keep identity credentials in OID; company/financial ledgers in Opoint; Omy connected product records in Omy; privileged owner memory in O; backups and recovery controls in OBackup; and provider execution state in the private EC2 connector database. Central governance does not mean unrestricted cross-service database access.

## 6. Current state and open gates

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
2. Build and test Opoint's standalone customer-local deployment profile and supported database adapters.
3. Validate the current Otya ecosystem OWeb/OEnd/OID browser path separately; retain existing hostnames and routes until its own staging/rollback acceptance.
4. Keep the public corporate website on its current OEnd route until a separate source/runtime decision and migration plan are approved.
5. Complete the EC2 connector's provider acceptance, OEnd signing and private Cloudflare path independently; keep live provider flags off until reconciliation passes.
6. Retire legacy routes or databases only after no-reference evidence, portable backups and restore rehearsal.

No production DNS, route, Worker, database, secret, provider, EC2, Elastic IP or payment setting is modified by this document.
