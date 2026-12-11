# Cloudflare-first infrastructure and self-hosted portability

**Status:** architecture decision baseline for review; no production infrastructure has been changed.
**Reviewed:** 2026-12-11
**Owner:** Otya platform architecture
**Scope:** Otya company infrastructure, OEnd integrations, and the future self-hosted deployment target.

## 1. Decision

Cloudflare is Otya's preferred first managed hosting platform, not a permanent single-vendor requirement. Keep Cloudflare as the default while it meets measured runtime, storage, database, security, regional, provider-egress and recovery requirements. Evaluate Supabase, AWS or another provider only for a specific capability Cloudflare cannot meet economically or technically; add the smallest possible adapter and preserve Otya ownership of business logic and data. Do not build multi-cloud complexity without a demonstrated requirement.

This does **not** mean Otya can operate without external service providers. WhatsApp Business, MTN, Airtel, Interswitch, banks, telecom networks, Google APIs, Apple App Store and Google Play are external service networks or distribution platforms. Otya connects to them through Otya-owned adapters; they do not own Otya's runtime, data architecture or deployment model.

Otya is private company technology. It is not a multi-tenant engine offered to other companies and is not to be licensed or distributed as a hosted platform.

The same application and domain logic must also be deployable to Linux infrastructure owned by Otya in the future. Cloudflare-specific APIs belong only in infrastructure adapters and platform entry points, not in business-domain modules.

## 2. Non-negotiable design rules

1. **One company, private core.** Engine, language, runtime, internal services, deployment code and operational configuration stay in company-controlled private repositories.
2. **Cloudflare first, not Cloudflare-only code.** Cloudflare is the current managed cloud provider; Otya-owned contracts preserve a self-hosted implementation path.
3. **One owner per capability and data set.** OID owns person identity; Opoint owns company membership, business permissions and its ledger; Omy owns Omy product data; O owns owner intelligence; OBackup owns backup and recovery; OEnd owns the shared API gateway and provider orchestration. Do not introduce a second identity service, central database or parallel business rules.
4. **Bindings inside the account.** Use Workers Service Bindings and resource bindings for internal Otya service calls. Do not send internal service traffic through public URLs without a documented reason.
5. **No secrets in clients or source.** Provider credentials belong in Cloudflare Worker Secrets or Secrets Store, referenced by name. Never embed them in APKs, browser code, source control, logs or release metadata.
6. **Fail closed.** Missing credentials, uncertain provider outcomes, invalid signatures or failed authorization must not result in access grants, payment completion or ledger postings.
7. **Production changes are gated.** New Workers, bindings, queues, database migrations, Gateway policies, DNS, secrets, provider activation and data cleanup require staging evidence, backup, rollback and post-change verification.
8. **No unnecessary services.** Do not provision every Cloudflare product because it exists. Add a product only for a measured workload and after checking availability, limits, retention, pricing and portability.

## 3. Cloudflare hosted deployment profile

Use the existing Otya Cloudflare account as the first hosted platform. Keep current product Workers and data ownership boundaries; do not merge services just to reduce resource count.

| Otya capability | Cloudflare implementation | Important boundary |
|---|---|---|
| Public and private HTTP APIs | Workers | OEnd remains the shared public API gateway; product Workers enforce their own authorization. |
| Internal service calls | Service Bindings | Keep product Workers private; each owning service re-authorizes the operation. |
| Product relational data | D1 | One authoritative database per owning product. No cross-product direct writes. |
| Private files, releases and archives | R2 | Private by default; authorize downloads and keep object ownership in the owning product. |
| Short-lived configuration/cache | KV | Never use as the authoritative financial ledger, company membership database or refresh-token store. |
| Asynchronous jobs | Queues plus dead-letter queues | Delivery is at-least-once; consumers must be idempotent and support replay and inspection. |
| Long-running multi-step operations | Workflows | Workflow state coordinates work; it does not replace the owning product's transaction or ledger. |
| Coordinated live state / per-entity locks | Durable Objects | Use only for workloads needing coordinated state; not a general-purpose replacement for product databases. |
| Internal browser tools | Cloudflare Access | Owner and internal admin surfaces only; do not gate public customer apps behind company Cloudflare identity. |
| Private network ingress | Cloudflare Tunnel / Workers VPC | Use for future Otya-owned servers and private services; never expose administrative ports publicly. |
| Provider/API secrets | Worker Secrets / Secrets Store | Use separate sandbox and production secret names and least-privilege credentials. |
| Application protection | WAF, rate limiting, Turnstile where appropriate | Tune by endpoint and audience; Turnstile is not authentication or authorization. |
| Telemetry | Workers Logs/Traces, Analytics Engine and OpenTelemetry-compatible application telemetry | Redact tokens, OTPs, payment data, message bodies and private customer content. |
| Media | R2 and, when justified, Stream/Images | Keep local-first playback and private media guarantees in Omy; managed media products are optional. |

Do not create a shared database for the whole ecosystem. The current eight D1 databases must be classified as active product databases or legacy/archive databases before any consolidation or deletion is considered.

### 3.1 Current account baseline

A read-only Cloudflare inventory on 2026-12-11 found:

- Six deployed Workers: `o`, `obackup`, `oend`, `oid`, `omy`, `opoint`.
- Eight D1 databases, six R2 buckets, three KV namespaces, six Queues, two Workflows and one Durable Object namespace.
- Two Cloudflare Access applications, two AI Gateways and one Secrets Store.
- No Hyperdrive configurations were present in the account at the time of the check.

This is an inventory snapshot, not a production-readiness certificate. Refresh it before each infrastructure change. Existing production resources are not to be renamed, deleted, rebound or migrated merely to match this document.

The `otya-release-events` queue currently has an R2 producer and no consumer. The existing OEnd configuration explicitly says not to attach a consumer until an idempotent release-intake handler is implemented and tested. Preserve that gate.

### 3.2 Zero Trust and egress readiness

A read-only account check on 2026-12-11 found:

- An Access organization exists at `dawn-moon-a169.cloudflareaccess.com`.
- The configured Access identity provider is One-time PIN only. SCIM provisioning and user deprovisioning are disabled in that provider configuration.
- The Gateway API returns a configuration record, but there are no configured Gateway locations and no dedicated Gateway egress CIDR pairs.
- The Gateway certificate binding is reported as `pending_deployment`.
- Gateway logging currently reports `redact_pii: false`.
- The inspected Gateway configuration did not establish whether HTTP and Network proxying is enabled.

These findings do not prove that Workers VPC public egress is ready. Before an egress test, the account owner must review Zero Trust organization setup, Gateway proxy settings, location/network configuration, logging redaction, and the provider's source-IP requirements. Do not enable TLS decryption for this use case; outbound provider egress does not require inspecting customer TLS payloads. Do not change the existing private-traffic policy or Access identity configuration as part of the egress test.

The Access identity provider above is for Cloudflare Access. It does not replace OID or the Otya direct staff-onboarding model. OID remains the company identity authority; Opoint remains responsible for its own membership and business permissions.

## 4. Provider egress decision

The earlier EC2 / AWS Elastic IP proposal remains historical and is not approved for provisioning. This is the status of that proposal, not a permanent prohibition on AWS. Use the provider decision matrix in [Hosting capacity and provider fallback policy](HOSTING_PROVIDER_CAPACITY_AND_FALLBACKS.md) before selecting a fallback.

Evaluate the Cloudflare Workers VPC + Gateway path first. If the current Cloudflare plan/account cannot provide a provider-accepted fixed source IP, do not use shared Cloudflare egress as a substitute. Keep the affected provider disabled while comparing (a) a future Otya-owned Linux host with an ISP/datacentre static IP and (b) a narrowly scoped AWS runtime with a static egress design such as a NAT Gateway and Elastic IP. Compare recurring compute, NAT hourly and per-GB charges, public IPv4 charges, region, operational burden and recovery before provisioning. No AWS resource is approved or created by this document.

Preferred test path:

1. Evaluate a Cloudflare Workers VPC Network binding using `network_id: "cf1:network"`.
2. Route outbound provider HTTP requests through Cloudflare Gateway using the VPC binding, rather than global `fetch()`.
3. Apply explicit Gateway allow/deny policies, DNS/HTTP/Network visibility, bounded destinations and rate controls.
4. Verify the actual egress IP observed by each provider's sandbox or allow-list process before requesting production allow-list changes.
5. Keep provider credentials in Worker Secrets / Secrets Store and keep callbacks on OEnd's existing public API hostname.

Cloudflare's current VPC Network documentation says `cf1:network` can send Worker traffic to public Internet destinations through Gateway, without a Tunnel or Mesh node, but only requests made through that binding use the path. It requires a configured Zero Trust organization and the Gateway proxy enabled for HTTP and Network traffic. Workers VPC is currently beta and documented as available on Free and Paid Workers plans during beta. Dedicated Gateway egress IPs are Enterprise-only; ordinary Gateway egress uses shared Cloudflare source IPs, which cannot uniquely identify Otya to a provider. Dedicated CDN egress IPs are a different product and do not satisfy this requirement. These conditions must be verified against Otya's account before implementation; this document does not assert that Gateway, the VPC binding or dedicated IPs are configured or included in the current account.

**Provider source-IP rule:** if MTN, Airtel, Interswitch or an SMS provider requires a fixed source IP, do not assume ordinary shared Cloudflare egress is acceptable. Verify a dedicated Cloudflare Gateway egress IP entitlement and actual provider acceptance first. If that is unavailable, defer that provider's production activation. A future Otya-owned server with an ISP/datacentre static IP and Cloudflare Tunnel is a possible company-owned fallback; do not silently introduce another cloud vendor.

Workers VPC is beta. Do not make critical payments depend on it until the exact account feature, current limits, provider connectivity, Gateway proxy and policy behavior, dedicated source IP (when required), observability and rollback are proven in staging. If a provider requires a fixed allow-list IP and Otya has no Enterprise dedicated Gateway egress IP, keep that provider disabled; the shared Gateway source IP is not a substitute.

### 4.1 Isolated egress probe implementation

A staging-only Worker has been added at `services/ug-payment-connector/cloudflare-worker/`. It binds `EGRESS` to `cf1:network`, accepts only an authenticated `GET /internal/egress-check`, and calls only the fixed Cloudflare trace endpoint. It has no product data bindings, provider credentials, payment routes, custom domain or production service binding.

The probe has unit tests for authorization, method/path restrictions, fixed destination, bounded response parsing, upstream failures and IPv4/IPv6 parsing. Its deployment is a separate manual GitHub Actions workflow with an exact confirmation string and staging-only secrets. No Worker has been deployed by the source change.

The current account workers.dev subdomain is `otyahq`; the manual workflow smoke-tests `otya-provider-egress-probe.otyahq.workers.dev`. Deploy only after the Zero Trust/Gateway proxy prerequisites above have been reviewed. A successful external trace response must still be matched to the corresponding Gateway log before claiming that policy enforcement is active.

## 5. Payment, messaging and webhook rules

OEnd remains the only public API entry point. The connector is not another public API host.

- OID authenticates the person.
- Opoint authorizes company membership, branch scope and financial permission and owns its ledger.
- OEnd validates the public API request, owns shared webhook ingress and routes approved operations to the relevant service.
- Provider adapters translate Otya capability contracts to provider-specific API calls.
- The owning product persists the authoritative business result and ledger entry.

Every provider adapter must comply with `docs/INDEPENDENCE/PROVIDER_ADAPTER_STANDARD.md`, including capability declaration, sandbox/live isolation, secret references, normalized outcomes, idempotency, signature verification, replay protection, status inquiry, audit records, health checks and export/exit notes.

For payments:
- Persist the payment intent and Otya idempotency reference before an external side effect.
- Treat an accepted provider request as pending, not as paid or settled.
- Treat an ambiguous timeout as UNKNOWN until authenticated status inquiry resolves it.
- Never blindly retry a transfer or switch to a different provider after an uncertain outcome.
- Post the product ledger only after independent confirmation and with a product-owned unique ledger reference.
- Do not enable live collection, payout or SMS routes until official Uganda-specific provider contracts, sandbox results, callback verification, reconciliation, settlement and written production approval are complete.

For communications, fallback is allowed only where consent, sender identity, duplicate risk, destination coverage and delivery semantics are known.

## 6. Portability contracts for an Otya-owned server

Domain modules must depend on Otya-owned interfaces. Cloudflare SDKs and bindings are implementation details of the Cloudflare adapter.

| Contract | Cloudflare adapter | Future self-hosted adapter |
|---|---|---|
| HTTP application runtime | Workers | Otya service host / OCI container / native Linux service |
| Relational store | D1 with explicit migrations | SQLite for embedded/small deployments; PostgreSQL for larger concurrent workloads after migration tests |
| Object storage | R2 | S3-compatible storage or a versioned filesystem adapter |
| Queue | Cloudflare Queues | Portable queue implementation or database-backed transactional outbox |
| Durable workflow | Cloudflare Workflows | Otya workflow runner with persisted state, retries and resume semantics |
| Entity coordination | Durable Objects | Otya actor/lock service with explicit ownership and lease semantics |
| Configuration/cache | KV | SQLite or a self-hosted cache; never authoritative business state |
| Secrets | Worker Secrets / Secrets Store | OS-managed secret store with equivalent access policies |
| Telemetry | Cloudflare Logs/Traces and Analytics | OpenTelemetry-compatible logs, metrics and traces |
| Edge/network | Cloudflare DNS, WAF, Access, Tunnel and Gateway | Otya-operated ingress/firewall/reverse proxy plus Cloudflare Tunnel where useful |

Portability is not achieved by translating one vendor API name into another. Each contract must specify consistency, transactions, retention, ordering, retries, concurrency, durability, access controls and failure behavior. Each adapter must pass the same contract tests.

Use OCI-compatible container images for portable services where containerization is appropriate. Keep the Rust Otya Engine and `.ot` compiler independent of Workers. The engine must be installable on supported Linux distributions without Cloudflare credentials; cloud connectivity is an optional adapter.

Do not introduce Hyperdrive simply to claim portability. Hyperdrive connects a Worker to an external PostgreSQL/MySQL database; it is useful only when a real PostgreSQL service exists. It is not a Cloudflare-hosted PostgreSQL database. When Otya owns a server later, a PostgreSQL deployment can be exposed privately through Tunnel/VPC and accessed through a deliberately designed adapter.

## 7. Backups and recovery

Backups must survive application mistakes, accidental deletion and loss of access to the Cloudflare account.

- Continue OBackup as the owner of backup and restore operations.
- Distinguish D1 Time Travel bookmarks from full SQL exports. A bookmark manifest is recovery metadata; it is not an independently portable copy of database rows.
- Persist portable exports and manifests in private R2 with object key, source database, schema version, creation time, byte count, checksum and retention metadata.
- Verify each export by reading it back and comparing its digest.
- Test import/restore into disposable databases and record `restoreCertified` only after the test passes.
- Keep a second encrypted copy under Otya control (for example, company-owned offline storage or a future company server) before treating Cloudflare as the only copy.
- Never create or store an account-wide D1 Write credential solely to automate exports without owner review of the scope and risk.

The existing OBackup documentation reports successful bookmark capture, but its manifests were marked `restoreCertified: false`; it also records that full SQL exports were not yet durably stored in R2. Treat this as an open recovery gate until fresh evidence demonstrates portable backup and restoration.

## 8. Environments, releases and change control

Use three logical environments:

- **Local:** reproducible local development with fake/sandbox providers and synthetic data.
- **Staging:** isolated Workers, databases, buckets, queues, workflow instances, secrets and domains. Never point staging at production ledgers or production credentials.
- **Production:** the existing deployed Otya services and their authoritative product data.

A staging environment is not safe merely because a Worker has a different name. Use separate resources, credentials and explicit configuration. Review any shared resource binding before running a staging test.

Every release must carry source commit, build artifact digest, schema migration version, compatibility date, configuration manifest and rollback target. Deploy code separately from data migrations. Keep migrations forward-only and tested; a Worker code rollback does not reverse a database migration.

## 9. Implementation sequence

1. Inventory and classify existing Cloudflare resources; preserve active resources and mark legacy resources only after code-reference checks.
2. Establish local/staging/production resource manifests and resource-name standards.
3. Build Otya infrastructure contracts and contract tests for storage, queues, workflows, secrets, identity and telemetry.
4. Prove the Workers VPC/Gateway outbound path in an isolated staging Worker; test a harmless HTTPS endpoint and verify Gateway logs and observed source IP. Do not test with live payment credentials.
5. Refactor the fail-closed Uganda connector scaffold away from AWS-specific assumptions only after the egress test and runtime constraints are verified. Keep provider adapters disabled.
6. Implement export-to-R2 and a disposable D1 import/restore test, without granting broad account permissions without review.
7. Demonstrate a self-hosted Linux deployment using the same service contracts and imported synthetic data.
8. Enable individual provider operations only after the relevant provider's official Uganda sandbox and production acceptance gates pass.

## 10. Explicitly not done by this decision

This document does not create VPC/Gateway bindings, Gateway policies, dedicated egress IPs, Workers, databases, queues, secrets, domains or provider accounts. It does not deploy or alter the EC2 connector, change DNS, migrate any production database, alter payment flows, or activate provider credentials.

It also does not make the Otya Engine complete. The separate `OtyaHQ/Otya` repository remains an experimental architecture/language foundation until the compiler, runtime, installer, tests and self-hosted deployment are implemented and verified. Keep confidential implementation out of that repository while it remains public.


## 11. Hosting plan and provider selection

The account's current plan and billing tier must be confirmed using an account credential with Billing Read permission. The inventory connection used for the 2026-12-11 review did not have that permission, so the account is not labelled Free or Paid in this decision. The measured usage snapshot and current vendor limits are documented in [Hosting capacity and provider fallback policy](HOSTING_CAPACITY_AND_PROVIDER_FALLBACKS.md).