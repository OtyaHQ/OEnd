# Otya platform capacity and Supabase decision

**Status:** capacity and architecture decision for review; no infrastructure has been migrated or provisioned.
**Reviewed:** 2026-12-11
**Owner:** Otya platform architecture
**Scope:** company-owned Otya services, hosted Cloudflare deployment, and future Otya-owned Linux deployments.

## 1. Decision

Keep Cloudflare as Otya's primary managed application platform. Do not migrate the ecosystem to Supabase and do not add Supabase as a second general-purpose backend just because the Cloudflare Free plan has limits.

Treat Workers Free as a development and low-volume testing tier. Before production traffic or reliability requirements exceed Free allowances, evaluate the Cloudflare Workers Paid plan first. It starts at a USD 5 monthly account minimum and includes substantially higher Worker request and CPU allowances. Resource-specific quotas and usage charges still need to be checked separately.

Keep Supabase as an approved optional PostgreSQL provider, not as a replacement for Otya's runtime, identity, gateway, queues, object storage, or product ownership model. Introduce it only when a measured product requirement needs PostgreSQL functionality or managed Postgres operations that D1 cannot satisfy economically or technically.

The decision is not that Cloudflare Free can handle every future workload. It cannot be assumed to do so. The decision is that the current architecture should scale in the same platform before adding a second backend vendor, unless a specific Postgres requirement justifies the exception.

## 2. Current Otya inventory and plan-verification gap

The read-only account inventory recorded on 2026-12-11 contained:

- Six Workers: `o`, `obackup`, `oend`, `oid`, `omy`, and `opoint`.
- Eight D1 databases, six R2 buckets, three KV namespaces, six Queues, two Workflows, and one Durable Object namespace.
- Two Access applications, two AI Gateways, and one Secrets Store.
- No Hyperdrive configurations at the time of inspection.

The eight D1 databases are close to the Workers Free account limit of ten databases. On the Free tier, D1 also has a 500 MB maximum per database and 5 GB total account storage. The database count and storage limits need to be reviewed before creating another D1 database.

The connected Cloudflare API credential did not include the `billing:read` permission. Therefore, the active Workers subscription, current plan, payment status, and actual billed usage could not be verified through the API. Do not infer that the account is on Free merely from the architecture inventory. The account owner must verify the plan and usage in the Cloudflare dashboard before a capacity or cost decision.

This is a dated inventory snapshot, not a guarantee that each resource is active, correctly configured, or production-ready.

## 3. Cloudflare Free and Paid capacity

The following are published plan limits checked on 2026-12-11. Product-specific limits may apply in addition to the Workers account plan.

| Area | Workers Free | Workers Paid / important detail |
|---|---|---|
| Worker requests | 100,000 requests per day | 10 million requests per month included; then usage-based charges |
| Worker CPU | 10 ms CPU per invocation | 30 million CPU milliseconds per month included; up to 5 minutes CPU per invocation |
| Worker subrequests | 50 per invocation | 10,000 per invocation |
| D1 database count | 10 per account | 100,000 included in the plan |
| D1 database size | 500 MB per database; 5 GB total account storage | 10 GB per database; up to 1 TB total account storage |
| D1 Time Travel | 7 days | 30 days |
| D1 query allowance | 5 million rows read and 100,000 rows written per day | 25 billion rows read and 50 million rows written per month included, then metered |
| R2 Standard storage | 10 GB-month per month | Metered above the free tier |
| R2 operations | 1 million Class A and 10 million Class B per month | Metered above the free tier; Internet egress remains free |
| Queues | 10,000 operations per day; 24-hour retention | 1 million operations per month included; default 4-day retention, configurable up to 14 days |
| Workflows | Available, but Free CPU and state/retention constraints apply | Included in Workers Paid; usage of steps and stored workflow state is billed |
| Workers AI | 10,000 Neurons per day free allocation | Paid plan can use more, with usage charges above the free allocation |

The Workers Paid base is USD 5 per month per account. It does not mean every resource is unlimited or included in that amount. D1 rows, R2 operations, Queue operations, Workflow steps/state, AI Neurons, and other metered services must be modelled separately. Use spending limits and usage alerts where available; alerts are not a substitute for application-level quotas and safe failure behavior.

### What this means for Otya

- The current six Workers fit below the published Free worker-count limit, but traffic, CPU time and D1 usage matter more than the number of Workers alone.
- Eight D1 databases leave little room under the Free database-count limit. Classify each database as active, migration-only, archive, or unused before provisioning anything else.
- D1 remains appropriate for product-owned relational data where SQLite compatibility and the D1 limits meet the workload.
- R2 remains the preferred Cloudflare object store for private backups, release artifacts and larger files, with object ownership and authorization kept in the owning product.
- Queue consumers must be idempotent because delivery is at least once. A Free Queue's 24-hour retention is not a durable audit log or a recovery strategy.
- Use Workflows for durable orchestration, not as a replacement for financial transactions, product ledgers, or certified backups.
- CPU-heavy compilation, media processing, large data transforms, persistent daemons, and native Linux services should run in a future Otya-owned Linux runtime or an appropriate container/compute product, not be forced into a short Worker invocation.

## 4. Supabase comparison

Supabase offers a managed PostgreSQL database and optional Auth, Storage, Realtime, and Edge Functions. Its strongest reason to enter Otya's architecture would be PostgreSQL or the managed database lifecycle—not the assumption that its Free plan has no practical limits.

| Area | Supabase Free | Supabase Pro |
|---|---|---|
| Price | USD 0 | Starts at USD 25 per month; first project included |
| Projects | Two active Free projects across the organization | Paid projects are not paused for Free-plan inactivity |
| PostgreSQL database | 500 MB per project | 8 GB disk per project included |
| File storage | 1 GB | 100 GB included |
| Egress | 5 GB | 250 GB included |
| Auth | 50,000 monthly active users included | 100,000 included, then usage-based |
| Edge Functions | 500,000 invocations included | 2 million included |
| Realtime | 2 million messages and 200 peak connections | 5 million messages and 500 peak connections included |
| Backups | No automatic daily backups; manual exports required | Daily database backups retained for 7 days |
| Inactivity | Free projects can pause after one week of inactivity | Pro projects are not paused for Free-plan inactivity |

Supabase Free is useful for a contained prototype or a non-critical proof of concept. It is not an appropriate default for Otya's production financial or identity data because it lacks automatic database backups and can pause inactive projects. Supabase Pro is a viable managed PostgreSQL option, but it adds a separate monthly project charge and usage billing.

## 5. Recommended split if Supabase is later justified

If a product needs PostgreSQL, retain Cloudflare Workers as the application and API runtime and connect the relevant Worker to Supabase PostgreSQL through Cloudflare Hyperdrive. Cloudflare documents this integration; Hyperdrive performs connection pooling between Workers and the database.

Do not move all Otya systems together. The product that owns the data must continue to own its schema, migration process, authorization rules, audit events and recovery procedure. Use separate database roles and least-privilege grants. Prefer one deliberately scoped database integration over a shared unrestricted database.

The following boundaries remain:

- OID remains the sole person-identity authority. Do not add Supabase Auth as a parallel Otya identity system.
- Opoint remains the owner of company membership, business permissions and financial ledger rules. A database migration must preserve transaction boundaries, idempotency, immutable journal history and reconciliation.
- Omy, OBackup, O and OEnd retain their existing data and service ownership boundaries.
- R2 remains the default Cloudflare object store unless a product-specific requirement makes Supabase Storage materially better.
- Cloudflare Queues and Workflows remain the default asynchronous and durable orchestration services.
- Supabase Edge Functions are not required when Otya already runs application logic in Workers.
- Secrets, database roles and connection strings must be isolated by environment and never placed in client applications or source control.

A future self-hosted Otya deployment must be able to replace both D1 and Supabase behind Otya-owned storage interfaces. Do not put Supabase SDK types or Cloudflare D1 APIs in the domain model.

## 6. Decision gates

Do not migrate a database or add a Supabase project until all applicable gates are met:

1. **Capacity evidence:** collect at least 30 days of request counts, CPU duration, D1 rows read/written, database size, R2 storage/operations, queue operations and Workflow state/steps. For a new production service, use representative staging load tests rather than waiting for production traffic.
2. **Actual account plan:** verify the active Cloudflare subscription, billing profile, spending policy and resource usage. The present API connection lacks Billing Read permission, so this is not yet confirmed.
3. **Technical need:** document the concrete feature that D1 cannot meet, such as a required PostgreSQL extension, SQL feature, query profile, or managed Postgres operational requirement. “More capacity” by itself is not sufficient until the Workers Paid and D1 paid allowances have been compared.
4. **Cost and failure model:** compare total monthly cost, backups, restore time, network latency from Workers, database connection limits, regional availability, provider outage behavior and data export costs.
5. **Portability:** prove an export and restore into an Otya-owned PostgreSQL instance or other supported self-hosted target. Preserve the product-owned schema and migration history.
6. **Security:** create least-privilege database roles; validate authorization at the Otya service boundary; keep financial and identity operations fail-closed; verify backup restoration before production cutover.
7. **Migration:** run a non-production rehearsal, reconcile row counts and critical business totals, rehearse rollback, and obtain explicit release approval before changing production traffic.

## 7. Capacity decision for the current stage

1. Keep existing production resources unchanged.
2. Do not create more D1 databases until the eight existing databases are classified and the current Cloudflare plan is verified.
3. Continue development and staging on the existing Cloudflare architecture within measured Free limits.
4. When production usage requires more headroom, evaluate the Workers Paid plan first and size each metered Cloudflare product separately.
5. Keep Supabase as a targeted PostgreSQL option only after a product-specific technical or operational need is demonstrated.
6. Continue building Otya Engine and its adapters so Cloudflare, PostgreSQL/Supabase and future Otya-owned Linux deployments are replaceable infrastructure choices—not dependencies embedded in the Otya language or business logic.

## 8. Official references checked on 2026-12-11

- [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Cloudflare Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/)
- [Cloudflare Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/)
- [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [Supabase pricing](https://supabase.com/pricing)
- [Supabase billing and quotas](https://supabase.com/docs/guides/platform/billing-on-supabase)
- [Supabase database backups](https://supabase.com/docs/guides/platform/backups)
- [Cloudflare Workers integration with Supabase](https://developers.cloudflare.com/workers/databases/third-party-integrations/supabase/)
- [Cloudflare Hyperdrive integration with Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/)
