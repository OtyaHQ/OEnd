# Otya architecture and operations source of truth

**Reviewed:** 2026-12-11  
**Purpose:** One navigation point for product ownership, client access, runtime architecture, identity, website delivery and operational controls.

This index is the authoritative entry point for Otya architecture documentation. It reduces conflicting plans by assigning one document to each decision area. It is not a production-readiness certificate. Live inventory evidence must be refreshed and dated separately.

## 1. Core decisions

1. **OWeb owns the website.** The public Otya website and browser-facing web application belong to one OWeb website deployment. The current repository slug OWeb still contains OHub documentation, not the website application. Rename the documentation repository to OHub and create a separate OWeb website source repository before production website extraction.
2. **OEnd owns the backend gateway.** OEnd is backend-only after website extraction. It owns the single public API hostname api.otya.site, versioned API contracts, private service routing, approved provider/webhook ingress, notifications and shared integration services.
3. **Web and mobile access differ.** Browser code calls same-origin OWeb server routes. OWeb calls OEnd privately through a Cloudflare Service Binding. Native apps use one public OEnd API base URL. No browser or mobile client calls product Workers, databases or providers directly.
4. **One public API, route groups by product.** Keep one OpenAPI contract under /v1; avoid a public hostname or independently deployed API for each screen, function, product or provider. The canonical Omy route is /v1/omy/*; legacy aliases stay until app-version evidence supports removal.
5. **One person identity, product-owned permissions.** OID is the person identity authority. Opoint and Omy grant their own permissions and own their own data. A valid login does not automatically authorize a product operation.
6. **Keep independent security boundaries.** OID, O, Opoint, Omy and OBackup remain separate product/service runtimes. Do not merge them just to achieve a numerical Worker target. OWeb is the one additional runtime justified by the independent website source/release lifecycle.
7. **Dynamic content is data, not code.** Public website content, site configuration and safe feature flags should be managed through a validated, audited draft/review/publish flow without a code deployment. Do not add another CMS vendor or database unless there is a demonstrated requirement.
8. **Production changes are gated.** Source merge is not deployment. DNS, routes, migrations, secret changes, provider activation and destructive cleanup require reviewed evidence, explicit approval, recovery and post-change verification.

## 2. Canonical document ownership

| Decision area | Canonical document | What it owns |
|---|---|---|
| Public API versions, authentication, compatibility, errors and client contracts | [Public API contract](PUBLIC_API_CONTRACT.md) | Single public gateway, route ownership, request rules and OpenAPI completion gates |
| Cloudflare-first hosting and self-hosted portability | [Cloudflare-first and self-hosted portability](CLOUDFLARE_ONLY_AND_SELF_HOSTED_PORTABILITY.md) | Default hosted resource roles, VPC/Gateway egress evaluation, portable contracts, backups and migration gates |\n| Hosting capacity and provider fallback | [Hosting capacity and provider fallback policy](HOSTING_CAPACITY_AND_PROVIDER_FALLBACKS.md) | Current Free/Paid limits, account usage evidence, Cloudflare Containers, Supabase/AWS alternatives and provider selection gates |
| Current measured account usage and runtime reliability | [2026-12-11 hosting capacity and reliability snapshot](../operations/2026-12-11-hosting-capacity-and-runtime-reliability.md) | D1/Workers/Queues/R2 activity, OEnd issues, billing-scope blocker and current actions |\n| Uganda payment and messaging provider integration | [Uganda payment connector](UG_PAYMENT_CONNECTOR.md) | Current fail-closed connector scaffold, provider acceptance and financial safety gates; legacy EC2 proposal is not approved |
| Product and service boundaries; source ownership; Python adoption | [Product boundaries and Python adoption standard](PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md) | Product responsibilities, data ownership, runtime boundaries, repository ownership and language migration rules |
| Website extraction; hostname migration; dynamic website content; OWeb-to-OEnd access | [OWeb website and Worker extraction](OWEB_WORKER_EXTRACTION.md) | Website source/release lifecycle, browser BFF, API entry model, content publishing and migration gates |
| Cloudflare services, hostname routing and Worker topology | [Cloudflare platform map](CLOUDFLARE_PLATFORM_MAP.md) | Host ownership, internal bindings and platform capability choices |
| Person identity, product profiles and social channels | [Identity, products and official channels](IDENTITY_PRODUCTS_AND_SOCIAL_CHANNELS.md) | OID, account IDs, product-specific sign-in and Telegram communications-only policy |
| Current public-safe runtime inventory | [Platform runtime registry](platform-runtime-registry.json) | Names and non-sensitive resource relationships |
| Operational resource names and migration discipline | [Resource naming and migration](../operations/RESOURCE_NAMING_AND_MIGRATION.md) | Naming, compatibility and cleanup rules |
| Latest live security evidence | [Production security baseline](../operations/production-security-baseline.md) | Dated assessment of live security and verification findings |
| Telegram use and production implementation record | [Telegram communications-only policy](../security/TELEGRAM_COMMUNICATIONS_ONLY.md) | Allowed outbound use and prohibited identity/recovery use |
| Shared email, SMS, push and Telegram identity; consent, templates and delivery controls | [Otya Communications Standard](COMMUNICATIONS_STANDARD.md) | Common sender identity, product channel boundaries, message categories and release gates |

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

The existing six product/service Workers remain the current runtime baseline: O, OBackup, OEnd, OID, Omy and Opoint. The target adds one OWeb website Worker after source/repository separation. The Uganda payment connector package is currently a fail-closed source scaffold, not a deployed runtime. The preferred hosted target is an OEnd-owned Worker adapter; a future self-hosted adapter may run on Otya-owned Linux infrastructure. Do not provision the legacy EC2/AWS proposal.

A separate source repository is not automatically another Worker. A Worker is justified by a distinct security, scaling or release boundary.

## 5. Central management without a central data pool

Centralize API schemas, generated clients, error envelopes, request IDs, authentication patterns, dynamic content, notification orchestration, logging, metrics, runbooks and reusable GitHub workflows.

Keep identity credentials in OID; company/financial ledgers in Opoint; Omy connected product records in Omy; privileged owner memory in O; backups and recovery controls in OBackup; and provider execution state in its approved, isolated persistence boundary. Central governance does not mean unrestricted cross-service database access.

## 6. Current state and open gates

As last checked on 2026-11-25:

- Six Workers are deployed; no OWeb Worker is deployed yet.
- The OWeb repository slug still points to OHub documentation, not the website app.
- OEnd's canonical Omy gateway code is merged but not deployed; the direct Cloudflare Omy route still requires a controlled migration.
- OEnd continues to host website application code and legacy unversioned routes.
- The Opoint dashboard's production deployment and hostname acceptance are incomplete.
- The Uganda payment connector source scaffold exists under services/ug-payment-connector/ and remains fail-closed. No provider adapter, provider credentials or live money movement have been enabled. The earlier EC2/AWS egress plan is superseded by the Cloudflare-only portability decision; do not provision it.

These are evidence snapshots, not desired end state. Refresh them after each accepted production migration.

## 7. Required sequence

1. Complete OHub/OWeb repository separation and stage the website.
2. Validate the single API contract and Omy compatibility through OEnd.
3. Prove Cloudflare Workers VPC/Gateway public egress in isolated staging, verify provider source-IP requirements, and redesign the fail-closed connector as an OEnd-owned adapter; keep live provider flags off until reconciliation passes.
4. Move website hostnames only after staging acceptance and rollback rehearsal.
5. Retire legacy routes or databases only after no-reference evidence, portable backups and restore rehearsal.

No production DNS, route, Worker, database, secret, provider, Gateway policy, egress IP or payment setting is modified by this document.
