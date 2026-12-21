# Cloudflare platform map for the Otya ecosystem

> **Owner-reviewed scope — 2026-12-21:** One company only. OWeb is the private OPoint browser channel, not the corporate website. Omy Play is the only public software product. Keep the four existing repositories and six production runtimes; do not introduce customer installations or new service providers solely for consolidation.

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
| `otya.site`, `www.otya.site` | OEnd (`oend`) — current asset route | Existing corporate website; canonical public website | Everyone |
| `opoint.otya.site` (candidate only) | To be verified | Company-only browser BFF, private OPoint API; not yet deployed | Authorized company staff |
| `otya.site/omy-play` | OEnd (`oend`) | Canonical public Omy entry; no separate hostname planned | Public consumers |
| `space.otya.site` | OEnd (`oend`) | Account/session and owner/admin surfaces | Signed-in account users; internal controls separately restricted |
| `api.otya.site` | OEnd (`oend`) | Versioned `/v1/auth`, `/v1/opoint`, `/v1/omy-play` gateway groups | Native clients and approved integrations |
| `docs.otya.site`, `status.otya.site` | OEnd (`oend`) — current asset routes | Compatibility aliases; canonical public paths are `otya.site/docs` and `otya.site/status` | Public |
| `space.otya.site/admin/ai` | OEnd (`oend`) | Existing private owner surface; no new hostname planned | Owner only; application authorization |

The public Otya marketing website remains one site. Product subdomains are application origins, not separate corporate websites. Keep the legacy public `otya.site/opoint` redirect to `/shop`.

## Existing runtimes: no per-subdomain Workers

Keep the current product Workers: `oend`, `oid`, `opoint`, `omy`, `o`, `obackup`. OWeb is the planned private browser channel; select a single company browser implementation and review its security boundary before any new deployment. No separate corporate website Worker or repository.

- **OEnd:** public edge/API gateway; plan a company-only browser BFF after staged authorization acceptance; do not move company data or ledger rules into OEnd.
- **OWeb:** private company browser client and same-origin BFF only; no direct database access.
- **OPoint:** its one Flutter client produces Android and Web builds. Choose one browser bundle after workflow and security parity; the current production inventory has no deployed OWeb or OPoint browser hostname.
- **Omy:** native Flutter app remains primary. Its public identity calls OID through `api.otya.site/v1/auth`; new clients use `api.otya.site/v1/omy`, with `/v1/omy-play` and `/omy-play` preserved as compatibility aliases through OEnd. The public Omy entry remains at `otya.site/omy-play`; do not create another hostname or expose its private API Worker.
- **OID:** identity only. Public consumers can register; OPoint company authorization remains independent.
- **OBackup:** private backup/recovery runtime with no public application hostname.

## Cloudflare services and intended use

| Cloudflare capability | Otya use | Boundary |
|---|---|---|
| Workers Custom Domains | Reuse the existing OEnd origins; consider a distinct company workspace origin only after staged authorization tests | Custom Domain makes the Worker the origin and manages DNS/certificate setup. Do not create attachments before host routing, tests and rollback are ready |
| Workers Static Assets | Corporate and Omy public assets in OEnd; choose one OPoint browser bundle after security and workflow parity | Public marketing assets may be cacheable. Authenticated OPoint HTML and API responses must be private/no-store |
| Service Bindings | OEnd -> OID, OPoint, Omy and O; company browser BFF -> approved private API contracts | Keep product API Workers inaccessible directly from `workers.dev`; service bindings are internal service calls, not a reason to duplicate endpoints |
| D1 | One authoritative database per product: OID, OPoint, Omy, OEnd | No cross-product direct reads/writes. Use parameterized prepared statements and forward-only migrations |
| R2 | OPoint private receipts/documents; Omy release assets/product-owned content; OBackup encrypted backup objects | Do not store user media libraries or Private/Vault content by default. Enforce object ownership and signed/authorized downloads |
| KV | Short-lived configuration/cache, non-authoritative throttling hints and ephemeral indexes where suitable | Never use KV as a ledger, company membership source or refresh-token database without explicit design review |
| Queues + dead-letter queues | Reliable notifications, product event delivery, retryable integration work and webhook fan-out | Producer/consumer contracts must be versioned and idempotent; failed messages need replay/inspection controls |
| Workflows | Durable backup orchestration, reconciliation, long-running provider follow-up and controlled operational jobs | Keep money posting in the owning service and database transaction; Workflows orchestrate, they do not become the ledger |
| Durable Objects | Omy Together live room coordination; OPoint live operational sessions/locks only where needed | Use for strongly coordinated live state, not as a general replacement for D1 |
| Turnstile | Public signup, contact and abuse-prone forms after its verification is enforced server-side | Not authentication and not an authorization decision |
| WAF and rate limiting | Protect public website, API gateway, login and high-risk write endpoints; tune per path and method | Do not rate-limit legitimate Omy consumer users using owner-only assumptions; product-level quotas and edge abuse controls remain distinct |
| Workers Logs, Traces and Analytics Engine | Request correlation, failure/latency trends, queue outcomes and product service health | Redact query strings and sensitive data; never log passwords, OTPs, bearer tokens, media contents or payment PINs |
| Cloudflare Access | Owner-only admin and internal tools, on the existing private owner surface where independently verified | Do not gate the public Omy consumer app or the normal OPoint company staff workspace with Otya-account-only Access policies |

## Session and trust boundaries

### OPoint

- OID authenticates a person. OPoint authorizes company membership, branch scope, role and financial permissions on every business request.
- The browser BFF on `opoint.otya.site` must use host-only Secure, HttpOnly, SameSite cookies. Use exact Origin checks and CSRF controls on mutations. Do not share a broad refresh cookie across every `*.otya.site` application.
- Do not use Cloudflare Access as the normal staff gate; staff product membership is verified independently of Cloudflare account membership.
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

1. Keep four repositories and the existing six production Workers. Select one company browser client based on real workflow and authorization parity; do not deploy a duplicate.
2. Preserve the OID, OPoint, Omy, OEnd and O data boundaries. Archive legacy D1 only after an isolated restore proves completeness and references are retired.
3. Keep native calls at `api.otya.site/v1/*`. Preserve compatibility paths, route aliases and private service bindings until installed-client and callback acceptance demonstrates a safe migration.
4. Use existing Cloudflare services first: Workers Static Assets, D1, R2, KV, Queues, Workflows, Durable Objects, Secrets Store and observability. Validate quotas, privacy and cost before new capabilities.
5. Use Resend for transactional email and the verified forwarded inbox; EgoSMS for approved SMS/OTP and telecom/payment providers only for their specialist rails. Keep Firebase only for device services that are required. Evaluate fixed egress only when providers mandate it.
6. Release the chosen company workspace through isolated staging, owner acceptance, membership/role/branch denial and same-origin session tests, verified backup/rollback and then the production deployment gate. Do not create tenant onboarding.
7. Verify public routes, Omy clients, provider callbacks and private authorization after every route or runtime migration.

## Account plan and cost controls

The currently audited zone is on Cloudflare's Free Website plan. This is not proof that every account-level product feature or usage quota is enabled. Before enabling a capability, verify its current plan availability, account permissions, usage/retention limits and expected charges in the Cloudflare dashboard/API. Prefer built-in Workers bindings and existing runtimes first; do not add another service or Worker just because Cloudflare offers it.


## Verified live snapshot — 2026-11-25

The target map above is not the live topology. The sanitized machine-readable read-only snapshot is maintained in [`platform-runtime-registry.json`](platform-runtime-registry.json). It intentionally excludes resource UUIDs, account identifiers, secret values, personal addresses and customer data.

Historical evidence below (read-only live check on 2026-11-25); old proposals are superseded by the current owner-reviewed scope above.

- Six production Workers are present: `o`, `obackup`, `oend`, `oid`, `omy` and `opoint`. All six have `workers.dev` disabled and preview URLs disabled. Worker logs and traces are enabled; Logpush is off. The former website-split proposal is retired.
- `oend` currently owns the `otya.site`, `www`, `api`, `space`, `docs` and `status` Custom Domains and serves the corporate site through its own Worker assets. There is no deployed `oweb` Worker yet; the public `OWeb` GitHub repository is currently the OHub documentation repository. The old separate-repository proposal is retired; sources are consolidated in OEnd.
- Live internal service bindings include OEnd to OID, O, Omy and OPoint; Omy and OPoint to OID; and O to OID/OEnd. Product Workers are not exposed through `workers.dev`.
- The current zone has no `opoint.otya.site` or `omy.otya.site` DNS/Custom Domain attachment. These were historical candidate ingress surfaces, not live endpoints.
- An explicit compatibility route `api.otya.site/omy-play*` currently targets `omy` directly, while OEnd also has an `OMY_API` service binding. The OEnd compatibility handler and canonical `/v1/omy/*` mapping are merged to `main` in [PR #397](https://github.com/OtyaHQ/OEnd/pull/397), and CI/security validation passed. It is not deployed yet; do not change the live route until the OEnd runtime is deployed and end-to-end verified.
- OPoint's production configuration currently has both payment and provider execution disabled. Keep them disabled until the independent provider, reconciliation and release gates pass.
- The backup Worker is configured against current and legacy D1 databases and the backup R2 buckets. Daily bookmark manifests are not portable SQL archives and are not proof of a successful independent restore. A separate isolated SQL restore drill is required.
- The `otya-release-events` queue has an R2 producer and DLQ but no consumer. This is intentional until the idempotent release-event intake handler is built and tested.
- Resend reports `otya.site` verified and sending-enabled. Receiving and open/click tracking are disabled. Delivery, delay, bounce, complaint, failure and suppression events are configured on the enabled webhook.
- The current DMARC policy is `p=none` (monitoring only). Review aggregate reports and all authorized senders before considering quarantine/reject enforcement.

The 21 December live inventory confirms the six OEnd domains and direct Omy legacy route remain. OWeb is not yet deployed. The registry is an evidence snapshot, not a declaration that all target architecture has been deployed. Re-run the read-only inventory after infrastructure changes and update the verification date. The remaining owner/deployment separation, staging provisioning, product ingress, BFF and backup-restore work remains tracked in the existing issues.

