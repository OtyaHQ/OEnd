# Cloudflare platform map for the Otya ecosystem

> **Product ownership correction — 2026-12-01:** OWeb is the independently installable authenticated Opoint browser workspace for computer users. It is not the public corporate website and this decision does not create a shared OWeb Worker. Keep the corporate website and its current OEnd asset routes unchanged until a separate corporate-site project is reviewed. Standalone Opoint/OWeb deployments run in customer-owned environments; the current Otya Opoint profile can continue using OEnd/OID. See [OWeb customer-installed workspace](OWEB_CUSTOMER_INSTALLED_WORKSPACE.md).

**Status:** target architecture and implementation checklist. This document does not change live DNS, custom domains, Worker configuration, databases, secrets or plan settings.

## Design rules

1. A hostname is not a reason to create a Worker. Keep Workers aligned to independently secured product runtimes and data ownership.
2. Public web entry points are separate from private product APIs. The gateway may receive public traffic, but each product Worker remains private and re-authorizes its own requests.
3. Prefer Cloudflare bindings over public HTTP calls between services in the same account.
4. Use each platform service for one clear job. Do not put authoritative financial state in cache, queues, analytics or object storage.
5. Enable a feature only after its plan availability, permissions, limits, retention and cost are checked in this account.

## Product hostname map

| Hostname | Edge Worker | Internal destination | Audience |
|---|---|---|---|
| `otya.site`, `www.otya.site` | OEnd (`oend`) — current asset route | Existing corporate website; keep unchanged pending a separate site project | Everyone |
| `opoint.otya.site` | OEnd (`oend`) | Host-specific browser BFF and private `OPOINT_API` service binding | Public sign-in page; company membership required for business data |
| `omy.otya.site` | Separate Omy-owned entry/host decision | Not part of the OWeb Opoint browser workspace; verify live owner before any routing change | Public consumers |
| `space.otya.site` | OEnd (`oend`) | Account/session and owner/admin surfaces | Signed-in account users; internal controls separately restricted |
| `api.otya.site` | OEnd (`oend`) | Versioned `/v1/auth`, `/v1/opoint`, `/v1/omy-play` gateway groups | Native clients and approved integrations |
| `docs.otya.site`, `status.otya.site` | OEnd (`oend`) — current asset routes | Existing docs/status presentation; keep unchanged until separate ownership is approved | Public |
| `o.otya.site` | Reserve; no new Worker by default | Could route to the existing owner surface after the user experience is designed | Owner only; Cloudflare Access plus O app authorization |

The public Otya marketing website remains one site. Product subdomains are application origins, not separate corporate websites. Keep the legacy public `otya.site/opoint` redirect to `/shop`.

## Existing runtimes: no per-subdomain Workers

Keep the current product Workers: `oend`, `oid`, `opoint`, `omy`, `o`, `obackup`. The only planned additional runtime is `oweb`, because the public website needs its own source and release boundary. The existing repository called OWeb is OHub documentation and must be renamed before a clean OWeb website repository is created.

- **OEnd:** public edge/API gateway; route `opoint.otya.site` to a dedicated OPoint browser BFF policy and the private OPoint Worker; do not move company data or ledger rules into OEnd.
- **OWeb:** public corporate site and public Omy entry. It must not access company databases, user private media or product authorization secrets.
- **OPoint:** its one Flutter client produces Android and Web builds. The Web bundle is owned by OPoint and is served by the existing private `opoint` Worker as static assets; OEnd fronts the subdomain and its browser BFF.
- **Omy:** native Flutter app remains primary. Its public identity calls OID through `api.otya.site/v1/auth`; new clients use `api.otya.site/v1/omy`, with `/v1/omy-play` and `/omy-play` preserved as compatibility aliases through OEnd. The `omy.otya.site` hostname serves public Omy entry content; do not expose the private API Worker there.
- **OID:** identity only. Public consumers can register; OPoint company authorization remains independent.
- **OBackup:** private backup/recovery runtime with no public application hostname.

## Cloudflare services and intended use

| Cloudflare capability | Otya use | Boundary |
|---|---|---|
| Workers Custom Domains | Attach `opoint.otya.site` to OEnd and attach corporate/Omy public hostnames to OWeb after staging; use for exact app/API origins | Custom Domain makes the Worker the origin and manages DNS/certificate setup. Do not create attachments before host routing, tests and rollback are ready |
| Workers Static Assets | Corporate public site assets in OWeb; OPoint Flutter Web bundle on the private OPoint Worker; Omy static entry/companion only when useful | Public marketing assets may be cacheable. Authenticated OPoint HTML and API responses must be private/no-store |
| Service Bindings | OEnd -> OID, OPoint, Omy and O; OWeb -> only approved public backend contracts | Keep product API Workers inaccessible directly from `workers.dev`; service bindings are internal service calls, not a reason to duplicate endpoints |
| D1 | One authoritative database per product: OID, OPoint, Omy, OEnd | No cross-product direct reads/writes. Use parameterized prepared statements and forward-only migrations |
| R2 | OPoint private receipts/documents; Omy release assets/product-owned content; OBackup encrypted backup objects | Do not store user media libraries or Private/Vault content by default. Enforce object ownership and signed/authorized downloads |
| KV | Short-lived configuration/cache, non-authoritative throttling hints and ephemeral indexes where suitable | Never use KV as a ledger, company membership source or refresh-token database without explicit design review |
| Queues + dead-letter queues | Reliable notifications, product event delivery, retryable integration work and webhook fan-out | Producer/consumer contracts must be versioned and idempotent; failed messages need replay/inspection controls |
| Workflows | Durable backup orchestration, reconciliation, long-running provider follow-up and controlled operational jobs | Keep money posting in the owning service and database transaction; Workflows orchestrate, they do not become the ledger |
| Durable Objects | Omy Together live room coordination; OPoint live operational sessions/locks only where needed | Use for strongly coordinated live state, not as a general replacement for D1 |
| Turnstile | Public signup, contact and abuse-prone forms after its verification is enforced server-side | Not authentication and not an authorization decision |
| WAF and rate limiting | Protect public website, API gateway, login and high-risk write endpoints; tune per path and method | Do not rate-limit legitimate external customer users using owner-only assumptions; product-level quotas and edge abuse controls remain distinct |
| Workers Logs, Traces and Analytics Engine | Request correlation, failure/latency trends, queue outcomes and product service health | Redact query strings and sensitive data; never log passwords, OTPs, bearer tokens, media contents or payment PINs |
| Cloudflare Access | Owner-only admin and internal tools, such as a future `o.otya.site` control surface | Do not gate the public Omy consumer app or the normal OPoint customer-company workspace with Otya-account-only Access policies |

## Session and trust boundaries

### OPoint

- OID authenticates a person. OPoint authorizes company membership, branch scope, role and financial permissions on every business request.
- The browser BFF on `opoint.otya.site` must use host-only Secure, HttpOnly, SameSite cookies. Use exact Origin checks and CSRF controls on mutations. Do not share a broad refresh cookie across every `*.otya.site` application.
- Do not use Cloudflare Access as the normal staff gate; customer staff are not members of the Otya Cloudflare account.
- Android continues to use OID-issued tokens in OS secure storage.
- Keep company responses and private assets out of shared CDN cache.

### Omy Play

- Public email/password registration and login go to OID at `api.otya.site/v1/auth/*`; Google linking remains optional according to OID policy.
- Omy's own connected-service API stays product-scoped and is reached through OEnd, not by exposing the private `omy` Worker.
- Omy ID does not grant OPoint company access. Local media, Private/Vault and playback remain local-first and work signed out.

### Owner operations

- Owner/admin routes use Cloudflare Access plus application-level owner authorization, audit records and explicit action approval.
- Never give the public website or product apps owner Cloudflare credentials.

## Deployment sequence

1. Confirm repository ownership: rename the public documentation repository from OWeb to OHub; create the actual OWeb source repository.
2. Complete OPoint Flutter client, OID company membership integration, OpenAPI client generation, Python API parity and isolated D1/OID staging.
3. Add the OPoint browser BFF hostname policy to OEnd, including host-only session cookies, CSRF, Origin checks, private/no-store responses and service-binding tests.
4. Build and test the OPoint Flutter Web assets in the existing private `opoint` Worker; keep its `workers.dev` hostname and previews disabled.
5. Deploy OWeb and OPoint changes to staging hostnames, verify route isolation, deep links, asset versioning, session scope, CORS policy, access checks and rollback.
6. Attach `opoint.otya.site` as an OEnd Custom Domain only after all host-specific tests pass. Attach `omy.otya.site` to OWeb for the public entry page after that page is ready.
7. Run smoke checks for public routes, unauthenticated OPoint access (must show sign-in/401 or safe onboarding), authorized user access, cross-company denial, Omy public registration, Omy connected APIs and owner-only controls.
8. Retain previous Worker versions and DNS rollback steps through the observation window. Do not delete compatibility aliases until client telemetry proves they are unused.

## Account plan and cost controls

The currently audited zone is on Cloudflare's Free Website plan. This is not proof that every account-level product feature or usage quota is enabled. Before enabling a capability, verify its current plan availability, account permissions, usage/retention limits and expected charges in the Cloudflare dashboard/API. Prefer built-in Workers bindings and existing runtimes first; do not add another service or Worker just because Cloudflare offers it.


## Verified live snapshot — 2026-11-25

The target map above is not the live topology. The sanitized machine-readable read-only snapshot is maintained in [`platform-runtime-registry.json`](platform-runtime-registry.json). It intentionally excludes resource UUIDs, account identifiers, secret values, personal addresses and customer data.

Key verified differences from the target (read-only live check on 2026-11-25):

- Six production Workers are present: `o`, `obackup`, `oend`, `oid`, `omy` and `opoint`. All six have `workers.dev` disabled and preview URLs disabled. Worker logs and traces are enabled; Logpush is off. The target website split adds one `oweb` Worker; it does not merge the existing security boundaries.
- `oend` currently owns the `otya.site`, `www`, `api`, `space`, `docs` and `status` Custom Domains and serves the corporate site through its own Worker assets. There is no deployed `oweb` Worker yet; the public `OWeb` GitHub repository is currently the OHub documentation repository. Rename that documentation repository to `OHub` and create a separate OWeb website source repository before deployment.
- Live internal service bindings include OEnd to OID, O, Omy and OPoint; Omy and OPoint to OID; and O to OID/OEnd. Product Workers are not exposed through `workers.dev`.
- The current zone has no `opoint.otya.site` or `omy.otya.site` DNS/Custom Domain attachment. These are planned ingress surfaces, not live endpoints.
- An explicit compatibility route `api.otya.site/omy-play*` currently targets `omy` directly, while OEnd also has an `OMY_API` service binding. The OEnd compatibility handler and canonical `/v1/omy/*` mapping are merged to `main` in [PR #397](https://github.com/OtyaHQ/OEnd/pull/397), and CI/security validation passed. It is not deployed yet; do not change the live route until the OEnd runtime is deployed and end-to-end verified.
- OPoint's production configuration currently has both payment and provider execution disabled. Keep them disabled until the independent provider, reconciliation and release gates pass.
- The backup Worker is configured against current and legacy D1 databases and the backup R2 buckets. Daily bookmark manifests are not portable SQL archives and are not proof of a successful independent restore. A separate isolated SQL restore drill is required.
- The `otya-release-events` queue has an R2 producer and DLQ but no consumer. This is intentional until the idempotent release-event intake handler is built and tested.
- Resend reports `otya.site` verified and sending-enabled. Receiving and open/click tracking are disabled. Delivery, delay, bounce, complaint, failure and suppression events are configured on the enabled webhook.
- The current DMARC policy is `p=none` (monitoring only). Review aggregate reports and all authorized senders before considering quarantine/reject enforcement.

The registry is an evidence snapshot, not a declaration that all target architecture has been deployed. Re-run the read-only inventory after infrastructure changes and update the verification date. The remaining owner/deployment separation, staging provisioning, product ingress, BFF and backup-restore work remains tracked in the existing issues.

