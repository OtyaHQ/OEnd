# Hosting capacity and provider fallback policy

**Reviewed:** 2026-12-11  
**Status:** architecture decision; no provider account or production infrastructure changed.  
**Applies to:** Otya's private company platform, OEnd integrations, product services and future Otya Engine deployment.

## 1. Decision

Use Cloudflare as Otya's first managed runtime and edge platform while it meets measured needs. Do not force every Otya workload onto the Workers Free plan. The Free plan is a prototype and low-traffic tier; moving to Cloudflare Workers Paid is the first scaling step because it preserves the current Workers, D1, R2, Queues, Workflows and service-binding architecture.

Evaluate Supabase when Otya has a concrete PostgreSQL requirement, and AWS when Otya needs a broader Linux/container runtime, larger managed database, or a provider-accepted fixed outbound IP that Cloudflare cannot provide on an acceptable plan. These are selective infrastructure adapters, not replacements for Otya's identity, product ownership, Engine or business rules.

Do not introduce two providers for the same authoritative dataset or dual-write financial state. Every extra provider must solve a measured requirement and have a documented cost, security, data-export, recovery and exit plan.

## 2. What the current account evidence says

A read-only Cloudflare inventory and usage query on 2026-12-11 found:

- 6 deployed Workers.
- 8 D1 databases. The Cloudflare API reported approximately 35.1 MiB combined database file size.
- During the 24-hour D1 insights window from 2026-12-10 18:07 UTC to 2026-12-11 18:07 UTC: 374 queries, 3,138 rows read and 6 rows written across the eight databases.
- 6 R2 buckets and 6 Queues.
- 1 Durable Object namespace.

This is prototype-scale recorded activity, not a forecast of launch traffic. It indicates that database load is currently very small. The 8 D1 databases are already close to the Workers Free plan's 10-database account allowance. For the longer usage window, current database totals and runtime reliability signals, see the [2026-12-11 hosting capacity and runtime reliability snapshot](../operations/2026-12-11-hosting-capacity-and-runtime-reliability.md).

**Billing limitation:** the connected Cloudflare credential did not include Billing Read permission. The subscription and account billing endpoints returned HTTP 403. The account's actual Workers Free/Paid plan, invoice and total usage-based charges therefore remain unverified. Do not infer the plan from the existence of Workers or from the `standard` usage-model field.

## 3. Cloudflare Free versus Paid

The published limits below were checked against Cloudflare's documentation on 2026-12-11. Recheck them before a plan change because vendor pricing and limits can change.

| Area | Workers Free | Workers Paid / relevant paid limits | Otya implication |
|---|---|---|---|
| Workers requests | 100,000 requests per day across the account | 10 million requests per month included; $5/month minimum account charge, then usage charges above included amounts | Six independent Workers share the account-level Free ceiling. Free can block requests after the daily cap; do not use it as the assumed production headroom. |
| Worker CPU | 10 ms CPU per invocation | Up to 5 minutes CPU per invocation; 30 million CPU-ms/month included | The Free CPU budget is restrictive for complex integration orchestration, document processing and engine-side work. |
| D1 databases | 10 per account; 500 MB per database; 5 GB total account storage | Up to 1 million databases; 10 GB per database; 1 TB total account storage | Otya has 8 databases already. Paid removes the immediate database-count pressure, but each D1 database still has a 10 GB ceiling and serial query execution. |
| D1 queries | 5 million rows read/day and 100,000 rows written/day across account | 25 billion rows read/month and 50 million rows written/month included | Current recorded D1 activity is far below Free row limits; watch query scans and growth rather than migrating prematurely. |
| Queues | 10,000 operations/day; 24-hour message retention | 1 million standard operations/month included; default 4-day retention, configurable up to 14 days | A delivered message commonly uses about 3 operations (write, read, delete). Free is roughly 3,333 successful small messages/day before retries and other queue activity. |
| R2 Standard | 10 GB-month storage, 1 million Class A and 10 million Class B operations/month; Internet egress free | Usage billed above included allowance; Internet egress remains free | R2 remains a good fit for private assets, releases and backup objects. |
| Linux/container execution | Cloudflare Containers unavailable on Free | Containers are available with Workers Paid; published instance profiles reach 4 vCPU, 12 GiB RAM and 20 GB disk | Use Containers for selected native/Linux workloads, after profiling and pricing. They do not turn Workers into a general-purpose virtual machine or replace the installable Otya Engine. |

References: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/), [Queues limits](https://developers.cloudflare.com/queues/platform/limits/), [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Containers overview](https://developers.cloudflare.com/containers/), [Containers limits](https://developers.cloudflare.com/containers/platform/limits/).

### First scaling choice

Before changing providers, confirm the actual Cloudflare plan and usage. If the account is Free, estimate the cost of upgrading the existing account to Workers Paid. The published minimum is $5/month, with 10 million requests and 30 million CPU milliseconds included; excess requests and CPU are charged separately. D1, Queues, R2, Containers, observability and other products each have their own usage model. A Workers Paid subscription is not a blanket unlimited-resource plan.

For payments and other business-critical queues, do not rely on the Free plan's 24-hour retention. Use Paid retention and verify retry, dead-letter, replay, idempotency and reconciliation behavior before enabling live provider operations.

## 4. Cloudflare's role for the Otya Engine

Keep the Otya Engine itself as a company-owned Rust/native Linux product with its own `.ot` language, compiler, runtime, package format, installer and service contracts. It must install and run without Cloudflare credentials.

Cloudflare Workers remain suitable for HTTP APIs, event routing, service bindings, short request handlers and managed state products. Cloudflare Containers (Paid) are a possible host for selected Linux container workloads and tools that need a filesystem or a non-Workers runtime. Profile the real Engine workload first. Containers have defined CPU, memory, disk, lifecycle, concurrency and egress limits; they are not a complete Linux distribution, mobile OS or unrestricted always-on server.

Keep the same Otya domain interfaces for hosted Workers, a Cloudflare Container, and a future Otya-owned Linux host. A deployment selects an adapter; business logic must not import Cloudflare, Supabase or AWS SDKs directly.

## 5. Supabase assessment

Supabase is principally a managed PostgreSQL application platform with database APIs, Auth, Storage, Realtime and Edge Functions.

**Good reason to use it:** a specific Otya service needs PostgreSQL features, more conventional relational tooling, SQL extensions, database ecosystem compatibility or a workload that has outgrown D1's single-database execution model.

**Not a reason to use it:** replacing OID identity, replacing OEnd, hosting the whole Engine, or duplicating R2 and Otya-owned product services without a requirement.

Published Supabase Free allowances include 2 active projects, 500 MB database size per project, 5 GB uncached egress plus 5 GB cached egress, 1 GB file storage and 500,000 Edge Function invocations. Free projects can pause after one week of inactivity and do not include automatic backups. Supabase Pro starts at $25/month; compute and overages must be included in the estimate. A production organization should not treat the Free plan as an always-on, backup-certified database.

D1 is SQLite-based and Supabase is PostgreSQL. Moving a D1 service to Supabase is a schema, SQL, driver, transaction and migration project—not a drop-in endpoint change. Require repeatable export/import, data validation, parity tests, rollback and restore rehearsal before moving an authoritative dataset.

Do not enable Supabase Auth as a second person identity authority. OID remains the canonical identity owner unless a separately approved identity migration changes that boundary. Opoint continues to own company membership, permissions and its ledger.

References: [Supabase pricing](https://supabase.com/pricing), [Supabase billing and plan quotas](https://supabase.com/docs/guides/platform/billing-on-supabase).

## 6. AWS assessment

AWS is the stronger fallback when a workload needs a broader infrastructure toolbox: general Linux compute, OCI containers, managed PostgreSQL, custom network topology, private connectivity, or stable outbound IPs for a provider allow-list.

Potential narrow patterns:
- **ECS/Fargate or EC2:** host a containerized Otya service or a persistent Otya Engine process.
- **RDS for PostgreSQL:** use only for a service that needs PostgreSQL and managed database operations.
- **Lambda:** use for isolated event handlers where its execution model fits; the published free tier includes 1 million requests and 400,000 GB-seconds per month.
- **Static outbound IP:** place the workload in a VPC and use a NAT Gateway with an Elastic IP. AWS charges for NAT Gateway availability by the hour and for each GB processed, in addition to other applicable network and public IPv4 charges. Price the actual target region before choosing this path.

AWS provides more control, but also adds VPC, IAM, networking, security-group, monitoring, backup, regional, cost and operational responsibilities. RDS continues to incur storage charges even when an instance is stopped. A fixed IP is not free simply because Lambda compute is serverless.

AWS is not approved or provisioned for Otya today. Re-open it only against a specific Cloudflare capability gap, provider sandbox requirement and written cost comparison.

References: [AWS Lambda pricing](https://aws.amazon.com/lambda/pricing/), [Amazon RDS pricing](https://aws.amazon.com/rds/pricing/), [AWS NAT Gateway pricing](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-pricing.html).

## 7. Provider selection order

1. **Prototype and low traffic:** current Cloudflare architecture, keeping provider operations sandboxed and fail-closed.
2. **First production growth step:** Cloudflare Workers Paid, if its measured limits and price meet the workload.
3. **Linux/native compute:** test Cloudflare Containers on Paid for bounded workloads. Keep the Engine installable and portable on Linux separately.
4. **PostgreSQL-specific requirement:** compare Supabase Pro with AWS RDS and an Otya-operated PostgreSQL host. Do not move data just for vendor variety.
5. **Provider fixed-IP or larger compute requirement:** test Cloudflare Gateway/VPC and verify actual source IP plus provider acceptance. If Cloudflare cannot provide a suitable dedicated egress IP on an acceptable plan, compare an Otya-owned static-IP Linux host with an AWS NAT/EIP design. Keep that provider disabled until the route and reconciliation tests pass.
6. **Regional and resilience requirements:** compare data residency, latency from Uganda/East Africa, provider support, backups and outage recovery before selecting any additional region/provider.

Workers VPC is currently in beta. The `cf1:network` binding can route requests through Cloudflare Gateway when Gateway HTTP and Network proxying are configured; only requests made through `EGRESS.fetch()` use that path. Dedicated Gateway egress IPs are an Enterprise add-on. Do not assume a Free/standard Gateway setup gives Otya a unique static allow-list IP. See [Workers VPC egress documentation](https://developers.cloudflare.com/workers-vpc/configuration/vpc-networks/).

## 8. Required Otya portability contracts

Before adding a second provider, define and test Otya-owned interfaces for:

- `HttpRuntime`: HTTP entry points and request lifecycle.
- `SqlStore`: transactions, isolation, migrations, query semantics and export.
- `ObjectStore`: object IDs, checksums, access control, versioning and retention.
- `Queue`: delivery guarantees, visibility, ordering, retry, dead-letter, replay and idempotency.
- `Workflow`: durable steps, checkpointing, retries, cancellation and compensation.
- `SecretStore`: scoped secret references, rotation and redaction.
- `EgressIdentity`: destination allow-list, source-IP identity, TLS behavior and audit evidence.
- `ComputeRuntime`: process lifecycle, resources, filesystem, signals and shutdown.
- `Telemetry`: redacted logs, metrics, traces and correlation IDs.

Each provider adapter must pass the same contract suite. Each authoritative dataset has one writer/owner. Avoid dual writes, cross-provider transaction assumptions and hidden vendor-specific semantics. OBackup must be able to export and restore data independently of the active hosting provider.

## 9. Cost and safety gates

Before a paid upgrade or new provider:
- Read actual billing and usage for the last 30–90 days; the current Cloudflare connection needs Billing Read permission before this can be done.
- Model normal, peak and abuse traffic; include egress, logs, backups, database storage, message operations, NAT and public IPv4 costs.
- Set spend alerts and a practical spending limit where the service supports them.
- Use separate local, staging and production resources and credentials.
- Run synthetic provider tests, load tests, failure injection, export/import and restore rehearsal.
- Obtain explicit owner approval before purchasing a plan, creating a paid resource, moving data, changing egress or enabling a live provider.

## 10. Current outcome

Cloudflare is sufficient for the observed prototype workload, but the actual account tier remains unverified. If it is Free, it is not the long-term production plan for Otya's growth: first assess the $5/month Workers Paid upgrade, including separate product limits and usage charges. Supabase and AWS remain documented options for specific requirements; neither should be added pre-emptively.

No subscription was changed. No Supabase or AWS account was created. No data was migrated. No Cloudflare production resource, payment provider, secret, route or Gateway policy was changed.
