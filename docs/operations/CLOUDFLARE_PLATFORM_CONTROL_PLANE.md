# Cloudflare as the Otya platform control plane

**Status:** platform operating standard and implementation sequence  
**Reviewed:** 25 November 2026  
**Owner:** Otya platform engineering

This document treats Cloudflare as an integrated platform for application execution, data services, security, delivery, analytics, automation and resilience. It does not authorize enabling every product indiscriminately. Each capability must have a defined workload, data boundary, owner, observability, recovery method, plan entitlement and cost limit.

## 1. Platform principle

Cloudflare is the shared platform control plane for Otya's edge and application infrastructure. It is not a replacement for product ownership or a single unrestricted database.

The intended model is:

- Cloudflare owns the network edge, request filtering, routing, application runtime, managed data primitives, background execution, platform security controls and platform telemetry.
- OEnd owns the public API gateway, common integration contracts and cross-product orchestration.
- OID authenticates people and manages account security.
- Omy owns connected media-product data and device-facing API behavior.
- Opoint owns company membership, branch authorization, workforce, inventory, retail and financial records.
- O owns the private owner experience and approval-gated operational intelligence.
- OBackup owns backup and recovery orchestration.
- OWeb owns public website presentation when its separate source/release boundary is completed.
- GitHub owns source control, review, CI, supply-chain checks and release provenance.
- Resend owns transactional email delivery; Firebase remains a supporting mobile notification/integrity service.

Centralized control does not mean centralizing all customer, identity, media or financial data. Product Workers must remain isolated by purpose and least-privilege bindings.

## 2. Cloudflare capability map

| Platform layer | Cloudflare capabilities | Otya responsibility |
|---|---|---|
| Edge and network | DNS, proxy, CDN, TLS, HTTP/3, DDoS, Argo, load balancing, cache rules | Protect and route public traffic; keep origins private where supported; avoid caching personalized data |
| Application runtime | Workers, Static Assets, Service Bindings, Durable Objects, Containers | Run each independently secured product/service boundary; use private bindings for service-to-service calls |
| Data services | D1, R2, KV, Durable Object SQLite, Hyperdrive where an external SQL service genuinely exists | Keep each data store owned by one service; enforce object ownership; use parameterized SQL; never use caches/queues as a financial ledger |
| Background work | Queues, DLQs, Workflows, Cron Triggers | Durable retries, idempotent consumers, replay controls and explicit failure handling |
| Application security | WAF managed/custom rules, DDoS, Bot controls, Turnstile, API Shield, Vulnerability Scanner, Page Shield | Layered edge protection plus server-side identity and object authorization; test false positives against mobile and provider traffic |
| Workforce and private access | Cloudflare Access, Gateway, Tunnel, WARP, device posture | Protect owner/admin and engineering surfaces; do not place ordinary customer-company staff behind Otya-account-only Access |
| AI platform | Workers AI, AI Gateway, AI Search, Vectorize, Browser Rendering, Agents SDK | Controlled inference, private retrieval, prompt/tool boundaries and privacy-aware telemetry |
| Observability and analytics | Workers Logs, Traces, Issues, Analytics Engine, Logpush, Security Center | Correlate requests, incidents, deployments, queue outcomes and platform findings; redact secrets and personal data |
| Media and content delivery | R2, Images, Stream, Cache | Product-owned uploads and release media; private media requires authorization before delivery |
| Email and domain trust | DNS, Email Routing, SPF, DKIM, DMARC; Resend integration | Keep domain authentication correct; roll out DMARC enforcement only after aggregate report review |
| Resilience | D1 Time Travel, exports, R2 backup copies, Workers versioning, Workflows, health checks | Prove portable backup, restore, integrity, RTO/RPO and rollback—not just successful object uploads |

Use Cloudflare products when they satisfy a real requirement. Do not add a second service to perform the same job without an explicit migration or reliability reason.

## 3. Security testing model

Security testing must cover three different targets. They are complementary and must not be confused.

### A. Cloudflare infrastructure and configuration assessment

Use Security Center and account/zone configuration assessments to identify exposed assets, insecure settings, DNS risks, WAF gaps, certificate issues and other Cloudflare configuration findings. Keep findings open until a change is made and independently verified. Do not dismiss findings merely to make the dashboard green.

### B. API and application authorization testing

Cloudflare's Web and API Vulnerability Scanner (API Shield) is the stateful DAST capability most relevant to cross-user and cross-company authorization defects. Its BOLA scan uses an OpenAPI description and two distinct credential sets:

- **Owner identity:** owns the synthetic resource being tested.
- **Attacker identity:** a different synthetic identity that should not be able to read, update or delete the owner's resource.

The scanner then sends API requests in both contexts to test whether object-level authorization is enforced. This is especially relevant to OID account records, Opoint companies/branches/staff, Omy device/user resources and owner-only O operations.

The scanner does not directly inspect D1 storage files or replace schema review, SQL analysis or general penetration testing. Its documented BOLA scan type must not be represented as broad SQL injection, XSS or database exploit coverage.

**Availability gate:** Cloudflare currently documents the Web and API Vulnerability Scanner as an Enterprise API Shield capability. Otya's inspected otya.site zone is on the Free Website plan and the API Shield configuration endpoint returned an entitlement denial. The scanner API currently has no configured target environments, credential sets or scans. No scanner run has been completed.

### C. Database and application code verification

Use several independent layers:

- SQLite/D1 schema and migration tests in CI.
- Foreign-key checks, schema drift checks and safe read-only database diagnostics.
- Parameterized prepared statements; validate type, length, range and business meaning for all inputs.
- CodeQL and dependency/security audits in GitHub.
- Negative authorization tests for unauthenticated, wrong-user, wrong-company, wrong-branch, wrong-role, suspended-user and cross-product requests.
- Isolated runtime integration tests against synthetic D1 databases.
- Controlled API DAST against an explicitly scoped staging endpoint.
- Backup export, restore and post-restore application checks.

A passing schema test does not prove access control. A passing API scan does not prove financial correctness. A clean dependency audit does not prove business authorization. Keep separate evidence for each layer.

## 4. Safe Otya scanner onboarding sequence

The scanner must not be pointed at a live production database or production customer records as the first test.

1. Create or confirm a dedicated staging API hostname on a Cloudflare-managed zone. Route only to a staging Worker and an isolated staging D1 database. Do not reuse a production route with a query-string flag to simulate staging.
2. Use an isolated staging identity provider or dedicated synthetic identities with no access to real accounts. Create separate owner and attacker users.
3. Seed synthetic resources for two different people and two different Opoint companies, branches and roles. Use fake personal details and fake financial records.
4. Publish an accurate OpenAPI description for the staging API. Every operation must specify method, path parameters, request/response schemas, authentication, permissions and expected status codes.
5. Create the scanner target environment for the staging zone, then create separate owner and attacker credential sets. Store credentials only in Cloudflare's supported credential facility; never put them in source control, workflow output or logs.
6. Run the BOLA scan and review each finding with the owning service team. Verify the defect with a deterministic regression test before fixing it.
7. Re-run the scan after remediation. Preserve the scan ID, finding, code change, regression test and clean verification as release evidence.
8. Promote the same tested code through the release process. Keep production DAST limited to an approved, rate-bounded, non-destructive test profile with synthetic data and an explicitly approved scope.

If a dedicated staging hostname/zone, isolated identities or required Cloudflare entitlement is unavailable, the scanner stays marked **blocked**, while existing isolated CI security tests continue.

## 5. Minimum authorization test matrix

| Product boundary | Required negative test |
|---|---|
| OID | A user cannot read or alter another person's account, authenticator, session or recovery records |
| Opoint | A user outside a company cannot read that company's data; a member cannot exceed branch, role, resource or transaction limits |
| Omy | A device/user cannot change another user's device registration, notifications, entitlement or private connected data |
| O | A normal account cannot reach owner tools; owner actions require the separate owner authorization and approval gate |
| OEnd | Public gateway cannot expose private Worker bindings, service credentials, internal errors or cross-product direct database access |
| OBackup | Ordinary application identities cannot export, delete or restore backups; restore requires a separately authorized operator decision |
| OWeb | Browser cookies remain host-only; mutation routes enforce Origin/CSRF protections; personalized responses are private/no-store |

For each protected object, tests must cover both a legitimate owner request and a different identity's denied request. Test reads and writes separately. Do not use a production customer object as a scanner fixture.

## 6. Data platform controls

### D1
- One authoritative database per owning service.
- Forward-only, versioned migrations with CI layout checks and production approval gates.
- Prepared statements for all parameterized user data.
- Index and query-plan review for hot paths; use D1 query metrics/insights to locate expensive queries.
- Periodic schema and migration drift checks.
- Foreign-key checks and database export/restore verification.
- Do not run undocumented repair SQL against production.

### R2
- Explicit public/private bucket policy by product and data classification.
- Private object access through owner-authorized Worker routes or short-lived signed access.
- Content-type, size, file-name and malware-validation controls on upload.
- Object lifecycle and retention policies; backup objects must be protected from ordinary product deletion.

### KV and caches
- Cache only public or explicitly non-authoritative content.
- Keep auth, account, company, financial, private media and owner data out of shared public cache keys.
- Treat KV as eventually consistent where applicable; never as the authoritative ledger, permission store or payment state.

### Queues and Workflows
- Version event envelopes and make every consumer idempotent.
- Use a DLQ for terminal failures; record reason, attempts and correlation ID.
- Require controlled replay; replay cannot double-post money, re-send an invitation or duplicate a notification.
- Use Workflows for durable orchestration, not as the system of record for transactions.

## 7. Observability and incident response

Every request and background operation should carry a correlation ID across OWeb, OEnd, product Workers, Queues and provider callbacks. Record outcome, latency, retry count and owning service. Redact bearer tokens, OTPs, session cookies, credentials, payment PINs, private content and unnecessary personal data.

The owner operations view should aggregate:
- Security Center open findings and changes in severity.
- WAF blocks/challenges and bot events, separated by product route.
- Worker errors, latency and exception trends.
- Queue backlog, retry rate and DLQ depth.
- D1 query latency, migration drift and storage growth.
- Backup completion, checksum verification and restore-test evidence.
- Provider webhook failures and unresolved financial outcomes.
- Deployments, configuration changes and incident acknowledgements.

Alert on state transitions and actionable thresholds, not every polling heartbeat. Each alert needs an owner, severity, evidence link, containment action and closure verification.

## 8. Resilience and cost controls

- Keep the production and staging data planes isolated.
- Retain native D1 Time Travel as a short-window recovery aid, not as the only backup.
- Maintain portable encrypted exports and separate R2 copies for critical databases.
- A successful backup write is not a successful restore. Run scheduled recovery drills into isolated disposable targets and validate schema, representative synthetic records and application health.
- Define per-service RTO and RPO; retain the cryptographic material required for recovery separately from ordinary application credentials.
- Use Worker sampling, retention, Logpush and analytics budgets intentionally. Full invocation logging and 100% sampling may be useful during a short investigation but should not become an unreviewed permanent cost commitment.
- Review plan entitlement and pricing before turning on Enterprise, API Shield, advanced Bot Management, Load Balancing, Images, Stream or other paid capabilities.

## 9. Current implementation gates

The live Cloudflare and repository inventory was inspected on 25 November 2026. The following statuses are evidence-based:

| Capability | Observed status | Next gate |
|---|---|---|
| Six product/service Workers | Deployed | Preserve service boundaries and check bindings after each release |
| Workers Logs, Traces and Issues | Enabled on inspected Workers | Establish common request correlation and retention/cost policy |
| D1 product databases | Eight current/legacy databases visible | Reconcile current vs legacy ownership; keep old databases until restore and no-reference evidence |
| R2, KV, Queues and Workflows | Present and in use | Verify retention, replay controls, portable backup and recovery |
| Security Center | Findings available | Remediate by risk and verify; reconcile findings for any zone not in the current zone inventory |
| Managed/custom WAF and rate rules | Rulesets present | Review broad skip actions and route-specific false-positive impact before edits |
| API Shield endpoint discovery | No discovered operations visible; config endpoint reports entitlement denial | Complete OpenAPI and evaluate entitlement |
| Web/API Vulnerability Scanner | No targets, credential sets or scans configured | Enterprise API Shield entitlement, staging hostname and synthetic owner/attacker identities |
| GitHub security pipeline | OEnd security workflow and OPoint verification workflow exist | Preserve checks; add cross-product negative authorization and DAST results only where supported |
| D1 integrity | Foreign-key checks returned no violations in the read-only check performed; PRAGMA integrity_check was rejected by the D1 query API | Do not mark database integrity certified; use supported export/restore and schema verification |
| Portable backup and restore | Backup workflow exists; manifest/bookmark evidence is not equivalent to a portable restore certification | Prove repeatable export, restore and application-level acceptance |



### Additional live inventory evidence (25 November 2026)

- The R2 `otya-release-events` bucket producer is present and the Queue has zero consumers. This is intentional in the current OEnd source: do not attach a consumer until idempotent release-event intake and replay behavior are implemented and tested.
- The `obackup` Workflow currently reports 24 completed instances and zero queued, running or errored instances. It covers eight current/legacy D1 targets and writes Time Travel bookmark/manifest evidence to three R2 backup destinations. The current manifests are not portable SQL archives and are not restore-certified; an isolated export/restore rehearsal remains mandatory.
- Six R2 buckets are present: `omy-prod-assets`, `otya-assets`, `otya-auth-backups`, `otya-core-backups`, `otya-player-releases` and `otyapoint-backups`.
- The repository contains `public/.well-known/security.txt` and a contract test, with an expiry of 1 September 2027. Security Center still returned an unresolved `security_txt_not_enabled` finding on `otya.site`. Do not close that finding based on repository presence alone: verify the public URL from the live Worker/edge after deployment, then allow Security Center to refresh or document the stale finding.
- OEnd's internal `SECURITY.md` now uses the same `support@otya.site` reporting address as the public security.txt and OHub disclosure policy; a regression test enforces this consistency.

## 10. Change-control rules

- No destructive SQL, production D1 restore, bulk export of customer data, DNS move, WAF-wide block, secret rotation or provider activation without explicit scope, backup, rollback and post-change verification.
- Do not expose Worker secrets, private origin details, account IDs, customer data, scanner credentials or internal incident findings in public documentation.
- Keep the Cloudflare account protected by two-factor enforcement and use dedicated least-privilege API tokens for any automated Otya integration. Never reuse a personal all-account token in a Worker.
- Record which Cloudflare plan and product entitlement was actually checked. A feature appearing in Cloudflare documentation does not mean it is available to the Otya account.
- Keep an operator-visible feature registry with status: active, configured but unverified, blocked by plan, blocked by permission, staging-only, not applicable or retired.

This document is a platform operating standard and current evidence summary. It is not a penetration-test certificate, compliance attestation, database-integrity certificate or production-readiness claim.
