# Cloudflare platform map for Otya and Atlas

**Live topology checked: 2027-01-01 (Africa/Kampala).** [Machine-readable platform runtime registry](platform-runtime-registry.json) is the source for observed names, environments, bindings and routing. [Ecosystem naming standard](ECOSYSTEM_NAMING_STANDARD.md) defines branding. This map does not represent production launch acceptance.

## Products and hostnames

- **Otya** is the public customer app; the Otya website is its corporate information, support and distribution channel. OEnd owns all six observed production custom domains: `otya.site`, `www.otya.site`, `api.otya.site`, `space.otya.site`, `docs.otya.site`, `status.otya.site`.
- **Atlas** is the private staff and management product. Atlas Web is its browser experience. Existing OPoint and OWeb identifiers are compatibility names, not separate product brands. The production browser ingress is `atlas.otya.site`, with native OID sign-in; authenticated business acceptance remains pending.
- Otya ID is the shared identity authority. OEnd, O, and OBackup are internal engineering services, not public apps. The disconnected retired media Worker is absent from the current inventory. Historical records and compatibility support must not be mistaken for an active product.
- No explicit zone-level Worker route override was returned on 25 December. The older direct Omy route and missing-staging observations are historical, not current deployment instructions.

## Verified runtime map

| Canonical label | Deployed Worker identifier | Environment | Observed role |
|---|---|---|---|
| OEnd | `oend` | Production | Website, versioned gateway, shared integrations |
| Otya ID | `oid` | Production | Identity, account security |
| Atlas API | `opoint` | Production | Staff and business API |
| O | `o` | Production | Shared internal intelligence |
| OBackup | `obackup` | Production | Backup and recovery |
| Atlas Web | `atlas-dashboard` | Production | Private staff browser workspace |
| Otya ID — Staging | `oid-staging` | Staging | Isolated identity |
| Atlas API — Staging | `atlas-api-staging` | Staging | Isolated business API |
| Atlas Web — Staging | `atlas-dashboard-staging` | Staging | Browser workspace |
| Atlas Quickteller ingress — Staging | `atlas-quickteller-staging-ingress` | Staging | Provider-test ingress |

All ten Workers have observability enabled. Six Atlas/OID Worker public-preview settings were rechecked and disabled; other preview settings retain their previous verification date. Atlas Web staging uses sampled diagnostics and redacted query strings, with raw invocation logs disabled. The staging Atlas API binds only its staging D1 and staging Otya ID service; Atlas Web staging binds staging Atlas API and staging Otya ID. No production business database is bound to a staging Worker in the inspected settings. The registry records exact current bindings, including backup bindings and any resources that do not appear in those bindings.

Atlas staging uses `atlas-staging.otya.site` under Cloudflare Access, restricted to owner acceptance until native staging OID is validated. This is not production staff access. The custom-domain API reports Cloudflare's deployment environment as `production`; the bound service, identity and database are staging-only. The live D1 catalogue contains eight databases; OBackup binds six production/legacy identity and core databases. The retired media databases and their bindings are absent from this inventory; nothing here authorizes additional deletion.

## Lean V1 environment contract

- Retain one reviewed product source and design; use separate runtime settings and data only where required for safe acceptance.
- Production has six Workers; staging has four, of which three form the minimum identity/API/dashboard stack. The fourth is a provider-test ingress and a retirement candidate after callback dependency and replacement validation.
- The only dedicated staging data resources are two D1 databases and one KV namespace. Do not add duplicate R2, queues, public website, backup service or owner runtime by default.
- Keep all production and staging identity secrets, sessions, data and provider execution isolated. Staging uses synthetic records, never production customer or employee data.
- Prioritize historical archive and unused-resource retirement over collapsing safe release boundaries. The two legacy databases still bind to OBackup, the historical release bucket still binds to OEnd, and live shared assets and queue dead-letter relationships must be preserved.
- Atlas staging API and dashboard releases passed. Native staging OID and full authenticated production acceptance are not yet certified.

## Naming and resource safety

The four actual KV titles were updated in place on 25 December with unchanged namespace IDs: `otya-end-production-kv`, `otya-id-production-kv`, `otya-owner-production-kv`, `otya-id-staging-kv`. Worker names, D1/R2 identifiers, queue names, workflow names and service-binding keys are kept until a reviewed migration establishes a safe replacement. They are technical contracts, not product titles. Do not create duplicates solely to rename identifiers. New resources follow the [naming standard](ECOSYSTEM_NAMING_STANDARD.md).

## Service and security boundaries

- Keep public website and private staff workspace separate origins/session scopes. Use same-origin BFF, host-only Secure/HttpOnly cookies, exact Origin and CSRF enforcement; do not use a broad cross-subdomain refresh cookie.
- Otya ID authenticates the person. Atlas independently checks company membership, branch scope, role and financial permission. O owner operations separately require owner authorization and step-up. Native clients use OEnd's versioned API, never direct database, provider or owner access.
- Prefer internal service bindings and product-owned D1 with prepared statements; do not use KV, R2, queues or analytics as the authoritative ledger. Keep private documents authorized, never public by default. Queue delivery/retries and provider callbacks require idempotency and reconciliation.
- Keep owner tools private. Cloudflare Access supplements owner authorization where verified; it must not replace customer identity or ordinary Atlas staff membership. Protect public entry points with server-side verification, WAF, rate limiting and abuse controls; redact all sensitive logging.
- Resend owns approved transactional email delivery; EgoSMS handles approved SMS. Firebase is limited to separately verified Otya Client device push. Do not expose service credentials to apps, commit credentials, enable push before registration or delivery testing, or enable payment before provider acceptance.

## Release and migration gates

1. Retain security/data boundaries and separately isolated staging. Verify source, CI, private bindings and authorization with actual role, branch and account-denial tests before any cutover.
2. When an identifier cannot be safely renamed in place, inventory callers and bindings, provision only the necessary replacement, validate schema and rollback/restore, switch through reviewed deployment, smoke-test, then decide on old-resource cleanup. A successful backup workflow alone is not restore evidence; retain independent isolated recovery evidence.
3. Keep client paths and provider callbacks stable during migration. Verify current custom domains, native clients, account recovery, provider callbacks, and private authorization after changes.
4. Check account-level product plan, limits, retention, privacy and cost before enabling new capabilities. The registry's zone plan, edge security and Resend evidence is dated 24 November and must be refreshed separately before making new claims or changing policy.

Older architecture proposals and their inventory evidence remain in Git history. This verified topology is not authorization to create or delete arbitrary resources or a production-readiness certificate.
