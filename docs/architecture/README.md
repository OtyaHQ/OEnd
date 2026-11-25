# Otya architecture and operations source of truth

**Reviewed:** 2026-11-25  
**Purpose:** One navigation point for product ownership, client access, runtime architecture, identity, website delivery and operational controls.

This index is the authoritative entry point for Otya architecture documentation. It reduces conflicting plans by assigning one document to each decision area. It is not a production-readiness certificate. Live inventory evidence must be refreshed and dated separately.

## 1. Core decisions

1. **OWeb owns the website.** The public Otya website and browser-facing web application belong to one OWeb website deployment. The current repository slug `OWeb` still contains OHub documentation, not the website application. Rename the documentation repository to OHub and create a separate OWeb website source repository before the production website extraction.
2. **OEnd owns the backend gateway.** OEnd is backend-only after website extraction. It owns the single public API hostname `api.otya.site`, versioned API contracts, private service routing, approved provider/webhook ingress, notifications and shared integration services.
3. **Web and mobile access differ.** Browser code calls same-origin OWeb server routes. OWeb calls OEnd privately through a Cloudflare Service Binding. Native apps use one public OEnd API base URL. No browser or mobile client calls product Workers, databases or providers directly.
4. **One public API, route groups by product.** Keep one OpenAPI contract under `/v1`; avoid a public hostname or independently deployed API for each screen, function, product or provider. The canonical Omy route is `/v1/omy/*`; legacy aliases stay until app-version evidence supports removal.
5. **One person identity, product-owned permissions.** OID is the person identity authority. Opoint and Omy grant their own permissions and own their own data. A valid login does not automatically authorize a product operation.
6. **Keep independent security boundaries.** OID, O, Opoint, Omy and OBackup remain separate product/service runtimes. Do not merge them just to achieve a numerical Worker target. OWeb is the one additional runtime justified by the independent website source/release lifecycle.
7. **Dynamic content is data, not code.** Public website content, site configuration and safe feature flags should be managed through a validated, audited draft/review/publish flow without a code deployment. Do not add another CMS vendor or database unless there is a demonstrated requirement.
8. **Production changes are gated.** Source merge is not deployment. DNS, routes, migrations, secret changes, provider activation and destructive cleanup require reviewed evidence, explicit approval, recovery and post-change verification.

## 2. Canonical document ownership

| Decision area | Canonical document | What it owns |
|---|---|---|
| Public API versions, authentication, compatibility, errors and client contracts | [Public API contract](PUBLIC_API_CONTRACT.md) | Single public gateway, route ownership, request rules and OpenAPI completion gates |
| Product and service boundaries; source ownership; Python adoption | [Product boundaries and Python adoption standard](PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md) | Product responsibilities, data ownership, runtime boundaries, repository ownership and language migration rules |
| Website extraction; hostname migration; dynamic website content; OWeb-to-OEnd access | [OWeb website and Worker extraction](OWEB_WORKER_EXTRACTION.md) | Website source/release lifecycle, browser BFF, API entry model, content publishing and migration gates |
| Cloudflare services, hostname routing and Worker topology | [Cloudflare platform map](CLOUDFLARE_PLATFORM_MAP.md) | Host ownership, internal bindings and platform capability choices |
| Person identity, product profiles and social channels | [Identity, products and official channels](IDENTITY_PRODUCTS_AND_SOCIAL_CHANNELS.md) | OID, account IDs, product-specific sign-in and Telegram communications-only policy |
| Current public-safe runtime inventory | [Platform runtime registry](platform-runtime-registry.json) | Names and non-sensitive resource relationship snapshot; its `verified_at` date controls its freshness |
| Operational resource names and migration discipline | [Resource naming and migration](../operations/RESOURCE_NAMING_AND_MIGRATION.md) | Naming, compatibility and cleanup rules |
| Latest live security evidence | [Production security baseline](../operations/production-security-baseline.md) | Dated assessment of live security and verification findings |
| Telegram use and production implementation record | [Telegram communications-only policy](../security/TELEGRAM_COMMUNICATIONS_ONLY.md) | Allowed outbound use and prohibited identity/recovery use |

A document outside its assigned area may link to a decision but should not define a competing version of that decision. When a document conflicts with this index, update the canonical owner document and then correct the stale reference; do not maintain two competing standards.

## 3. Client access contract

The public API gateway and route compatibility rules are specified in [Public API contract](PUBLIC_API_CONTRACT.md).

### Browser applications

```text
Browser
  -> same-origin OWeb route
  -> OWeb server-side BFF
  -> private OWeb-to-OEnd Service Binding
  -> OEnd gateway / shared service
  -> private product or identity Service Binding
  -> owning service data store
```

Browser JavaScript uses relative same-origin URLs. OWeb performs session, origin/CSRF, request validation and safe response handling. OEnd routes to the owning service. The owning service re-checks the actual product permission and data scope.

### Native mobile applications

```text
Native app
  -> https://api.otya.site/v1/*
  -> OEnd public API gateway
  -> private service binding
  -> OID / OMY / OPOINT / approved capability
```

Mobile uses one API hostname and a typed client generated from the shared OpenAPI contract. It must not contain provider credentials or private Worker URLs.

## 4. Runtime model

The current production baseline is six Workers: O, OBackup, OEnd, OID, Omy and Opoint. The website extraction temporarily adds one OWeb Worker during migration, so seven may exist during coexistence. No per-page or per-endpoint Workers are required.

The steady-state consolidation candidate is **six Workers**, if Omy can be moved into OEnd as a separately maintained product module without losing release safety or performance. Keep Omy's D1/R2 data ownership, migrations, authorization rules and product tests isolated even if its runtime module shares the OEnd Worker. This consolidation is conditional on route parity, app compatibility, traffic/latency comparison, load tests and a tested rollback. If Omy needs its own release cadence, fault isolation or scaling, retain seven.

Do not force the system down to three or four Workers by combining identity, company financial operations, owner-only control and backup credentials. Those are distinct security and recovery boundaries; the safer simplification is one public API, one web entry, shared contracts and fewer duplicated deployment/API layers.

| Runtime | Owns | Does not own |
|---|---|---|
| OWeb | Public website, public content rendering, page routes/assets, SEO and browser-facing BFF | Identity authority, product ledgers, product databases, private owner tools or provider secrets |
| OEnd | Single public API gateway, shared integration contracts, routing, notifications, webhooks and platform telemetry; may host Omy's product module after the consolidation gates pass | Product-specific financial records, OID credentials, Omy local media, Opoint authorization rules or owner memory |
| OID | Person identity, authentication, sessions and account security | Product/company permissions |
| Omy | Optional connected media APIs, release/device/feedback and Omy product records | User's local media library/Vault or Opoint business data |
| Opoint | Company/branch membership, workforce, retail, inventory and agency operations | Global identity secrets or Omy data |
| O | Private owner assistant, approved tools and owner operational state | Public user features or unapproved production actions |
| OBackup | Backup, retention, integrity and restore orchestration | Normal application traffic or business rules |

A separate source repository is not automatically another Worker. A Worker is justified by a distinct security, scaling or release boundary.

## 5. Website and dynamic content standard

OWeb should render typed content owned through OEnd's content capability. Use the existing appropriate OEnd D1 data store for structured metadata and R2 for media. Do not add a second database or CMS solely for the website.

The initial content model covers navigation, site settings, page sections, product cards, announcements, FAQs, downloads/release metadata, SEO fields, legal links, footer/contact data and English/Luganda variants.

Publishing must support validated drafts, reviewer approval where required, immutable revisions, actor/time audit records, preview protection, scheduled publish where needed, cache invalidation, archive and rollback. Never render arbitrary executable scripts or unsanitized HTML. Public site flags can change presentation or rollout behavior; they cannot enable payment execution, bypass authorization or grant owner privileges.

## 6. Central management without a central data pool

Centralize:
- API schemas, typed clients, error envelopes and request/correlation IDs.
- Authentication integration patterns and shared security defaults.
- Site content publishing, dynamic configuration and notification orchestration.
- Logging conventions, metrics, alerts, runbooks and deployment approval policy.
- Reusable GitHub workflows and release evidence.
- Infrastructure naming and compatibility/deprecation policy.

Keep separate:
- Identity credentials/session records in OID.
- Opoint company, workforce, inventory, cash and financial ledgers in Opoint.
- Omy connected product records in Omy; local media remains on-device.
- Owner memory, privileged tools and approvals in O.
- Backup credentials, archives and restore controls in OBackup.

Central governance does not mean unrestricted cross-service database access.

## 7. Current-state facts and open gates

As last checked on 2026-11-25:

- Six Workers are deployed; no OWeb Worker is deployed yet.
- All currently configured website and API custom hostnames still terminate at OEnd. The website hostname transfer is not complete.
- The GitHub repository named `OWeb` is still the public OHub documentation repository. Its main branch has no website build configuration or application source. The repository rename/create operations require GitHub organization administration not available through the connected GitHub actions.
- The Cloudflare zone still has a direct route for `api.otya.site/omy-play*` to OMY. Omy mobile currently uses `https://api.otya.site/omy-play` as its base URL. OEnd compatibility code and tests are under review; do not move the live route until the new OEnd code is deployed and end-to-end verified.
- The current OEnd gateway has separate versioned groups for OID, Opoint and the Omy compatibility path. The pending OEnd change introduces the shorter `/v1/omy/*` group. A complete OpenAPI specification and generated client set were not found in the repositories at this review; the current gateway source is the routing implementation, not a full documented API contract.
- OEnd also serves legacy unversioned `/api/*` routes while it still hosts the website. These include blog publishing and Omy-related bookmark/equalizer endpoints. They must be inventoried and migrated behind the correct OWeb BFF or owning product API before the OEnd website routes are removed.
- OEnd still contains website rendering/application code. The backend-only extraction is not complete.
- The Opoint dashboard source exists, but production dashboard/domain acceptance is not complete.
- Production data stores and legacy database resources have not been merged or deleted by this architecture programme.

These statements are evidence snapshots, not desired end state. Refresh them after each accepted production migration.

## 8. Data ownership and dynamic-content findings

A read-only inspection of the live `otya-end-db` schema on 2026-11-25 found:

- `blog_posts` is used by the OEnd public blog API. It supports published post reads and admin writes, but the current POST route publishes immediately; an immutable revision history and full draft/reviewer/scheduled-publish workflow are not yet evidenced. Thus dynamic content is partial, not complete.
- `announcements` and `faq` tables exist, but their complete editor/API/rendering flows were not established by this audit.
- Omy-origin tables such as `bookmarks` and `eq_presets` also exist in the OEnd database and OEnd has corresponding browser API routes. The current Omy Flutter main branch appears to keep playlists, history and equalizer local-first and no direct calls to these two OEnd routes were found in the code search. This does not prove that no older installed client or web surface uses them.
- Other tables such as `play_history`, `history`, `playlists` and `pro_status` require route, migration, client-version and traffic-reference checks before any retirement.

This confirms that website content is partly data-backed, but the complete dynamic website/content-management system is not yet implemented. Before moving OEnd's website code, inventory all uses of these routes and tables. Migrate any still-required Omy account-sync feature into the private OMY service and `omy-prod-db` with an idempotent export/import, row/checksum reconciliation, app compatibility plan and tested rollback. Do not delete old rows or tables based on code-search absence alone.

For dynamic website content, retain OEnd as the content API/data owner during the web extraction, but add a versioned schema and draft/review/publish/revision/audit/cache-invalidation workflow. Reuse the existing OEnd database only after the Omy legacy-data ownership work is complete; do not add a CMS database.

## 9. Required sequence

1. Complete repository separation: rename current OWeb docs repo to OHub and create the separate OWeb website source repo.
2. Build and stage OWeb with an OEnd staging service binding and dynamic content workflow.
3. Validate same-origin browser BFF routes, API contract and Omy compatibility through OEnd.
4. Move website hostnames to OWeb only after complete staging acceptance and a tested rollback.
5. Retain only `api.otya.site` and the explicitly approved account/portal ingress on OEnd.
6. Remove OEnd website code only after production traffic, references and browser tests prove it is unused.
7. Extract product source/deployment ownership service by service where it reduces coordination and improves security; do not rewrite all Workers at once.
8. Retire legacy routes or D1 databases only after no-reference evidence, portable backups and restore rehearsal.

No production DNS, route, Worker, database, secret or provider setting is modified by this document.
