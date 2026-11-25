# Otya Cloudflare live security and platform audit

**Assessment date:** 25 November 2026  
**Scope:** Connected Otya Cloudflare account, otya.site zone, deployed Worker/D1/R2/Queue/Workflow inventory and connected Otya repositories.  
**Status:** Read-only live assessment plus source changes in review. This is not a penetration-test certificate or a complete database-integrity attestation.

## 1. Platform and entitlement

The connected account is the Otya account. The inspected `otya.site` zone is on the Free Website plan. The account member has two-factor authentication enabled. The current connection can read account/zone configuration, deployed Worker settings, D1 metadata and security findings.

Cloudflare's Web and API Vulnerability Scanner is not currently entitled on this zone: the API Shield configuration endpoint returned an entitlement denial. Scanner target environments, credential sets and scans are all empty. No Cloudflare BOLA/DAST scan has been run.

This scanner is an authenticated API authorization test. It needs an OpenAPI contract and two synthetic identities (resource owner and attacker). It is not a direct SQL attack against D1 and does not replace database, source-code or financial-invariant testing.

## 2. Deployed platform inventory

| Resource | Live count | Notes |
|---|---:|---|
| Product/service Workers | 6 | `o`, `obackup`, `oend`, `oid`, `omy`, `opoint` |
| D1 databases | 8 | Current and legacy resources; preserve legacy data until restore/no-reference evidence |
| KV namespaces | 3 | Used for runtime/cache/config purposes |
| R2 buckets | 6 | Omy assets, Otya assets, backup archives and player releases |
| Queues | 6 | Includes push queues, DLQs and release-event queues |
| Workflows | 2 | OBackup and OEnd release orchestration |
| AI Gateways | 2 | `o-gateway` and `otya-next-gateway` |
| Cloudflare Access apps | 2 | Owner/admin and company-provisioning paths only |

The OBackup Workflow has 24 completed instances and zero queued, running or errored instances at the time of assessment. The existing backup process stores D1 Time Travel bookmark/manifest evidence in R2; this is not a portable SQL archive and is not a restore certification.

The `otya-release-events` queue has an R2 producer and no consumer. This is intentional in the current design: do not attach a consumer until idempotent release-event intake and replay behavior are implemented and tested.

## 3. Edge, bot and WAF configuration

The live `otya.site` Bot Management configuration reports:

- Bot Fight Mode: disabled.
- AI Labyrinth / crawler protection: disabled.
- AI bot and content-bot protections: disabled.
- AI search/training/user crawler preferences: disabled.
- Latest bot model: enabled/current.

Bot Fight Mode was not enabled during this assessment. It can issue challenges to automated traffic, and Otya must first verify compatibility with native Omy clients, OID sign-in, API clients and provider callbacks. AI Labyrinth also remains off pending a decision about how Otya wants AI crawlers to interact with public product and developer content.

The Otya custom WAF ruleset has three rules:
1. A `cf.client.bot` skip rule allowing verified Cloudflare bots to bypass managed WAF and edge rate-limit phases.
2. Managed challenge for medium threat-score requests.
3. Block for high threat-score requests.

The sensitive endpoint rate limit is 20 requests per 10 seconds per source IP/colo for selected identity, owner/admin and chat paths. Its expression independently excludes verified Cloudflare bots.

The inspected Cloudflare Managed Free Ruleset (44 rules), normalization ruleset (4), response firewall ruleset (1), and DDoS L7 ruleset (148) had no skip actions. Therefore, the Security Center `skip_above_threshold` finding is caused by one skip among three Otya custom rules (33%). The verified-bot exemption is intentional and must be reviewed for crawler false positives before removal; it is not an unknown blanket bypass.

## 4. Security Center findings

Security Center returned 11 unresolved findings: 5 moderate and 6 low.

For `otya.site`:
- Moderate: `skip_above_threshold` — one verified-bot skip action in the three-rule custom WAF.
- Moderate: `manage_bot_fight_mode` — Bot Fight Mode currently disabled.
- Low: `no_challenge_ai_bots` — AI Labyrinth currently disabled.
- Low: `security_txt_not_enabled` — source file exists, but the public endpoint could not be verified from the connected execution environment.
- Low: `dmarc_record_insecure_policy` — current DMARC is still `p=none`, intentionally monitoring before enforcement.

For `petersmartlink.com`:
- Moderate: `skip_above_threshold`.
- Moderate: `manage_bot_fight_mode`.
- Moderate: `cname_record_not_proxied` on `api.petersmartlink.com`.
- Low: `no_challenge_ai_bots`.
- Low: `security_txt_not_enabled`.
- Low: `root_record_missing`.

The `petersmartlink.com` findings need reconciliation against current zone inventory before changes; the connected zone read did not validate the referenced zone ID. Do not blindly alter compatibility DNS, provider email records or Resend return-path records.

DMARC remains at `p=none` because the live DNS comment explicitly states enforcement is intended only after aggregate report review. Do not switch to quarantine/reject until all legitimate sender sources are verified, including Cloudflare Email Routing and Resend.

## 5. Database verification

A read-only `PRAGMA foreign_key_check` was run against all eight visible D1 databases. It returned zero rows for every database.

The D1 query API rejected `PRAGMA integrity_check` with HTTP 400. Consequently, no full SQLite integrity certification is claimed. Schema inventory and foreign-key checks do not prove data integrity, financial correctness, tenant isolation or recoverability.

Opoint already has an isolated backend test workflow and CI tests for authentication, membership, branch scope, work-area assignment, stock/cash/ledger invariants and an isolated Miniflare D1 sales-route test.

## 6. Staging and DAST readiness

The connected account does not contain the Opoint staging D1 ID referenced by its current staging configuration. The expected `opoint-api-staging` and `otya-id-staging` Worker scripts also return 404. The API staging source/configuration exists, but the runtime is not provisioned in this account.

Do not run the Cloudflare scanner or active DAST against production customer data. Before BOLA scanning, provision a single isolated staging environment with:
- Dedicated staging API Worker and D1 database.
- Dedicated OID staging service and synthetic owner/attacker accounts.
- OpenAPI document covering protected methods and object identifiers.
- Synthetic Opoint company/branch resources and Omy devices/notifications.
- Owner and attacker credentials stored in the scanner's credential facility, not in GitHub or source files.

## 7. Source changes in review

- **OEnd PR #401 — Cloudflare platform control plane:** adds the integrated Cloudflare operating standard and records scanner entitlement, live evidence, data controls, security tests, observability and recovery gates. Its validation-only workflow passed with all production deploy jobs skipped. Secret/security baseline and dependency review passed. CodeQL analysis completed but SARIF upload failed; retry or GitHub code-scanning permission/availability verification remains open.
- **OPoint PR #181 — API boundary tests:** adds synthetic authentication, company, branch/work-area and privacy-redaction regression tests, and corrects the staging identity binding name. Backend CI, Opoint verification, CodeQL, dependency audit and security baseline passed.
- **Omy PR #213 — device registration ownership:** adds an atomic D1 owner condition so anonymous or different-user requests cannot overwrite another person's registered device. Four synthetic regression tests cover anonymous takeover, cross-user takeover, same-owner refresh and claiming an unlinked guest device. Backend CI passed 25 tests with 0 failures; separate Flutter and release-mode validations were still running at capture time.

These pull requests are not production deployments. No live database, DNS, WAF, bot, email, signing or provider settings were modified by these changes.

## 8. Remaining operational gates

1. Obtain the Cloudflare API Shield entitlement required for the Web/API Vulnerability Scanner, or keep the scanner explicitly marked unavailable.
2. Provision and verify one isolated Otya staging runtime; reconcile stale Opoint and Omy staging IDs before testing.
3. Complete API OpenAPI contracts and synthetic owner/attacker fixtures.
4. Review the verified-bot WAF skip for false-positive risk and evaluate Bot Fight Mode/AI Labyrinth separately.
5. Verify `https://otya.site/.well-known/security.txt` from an external client and let Security Center refresh the finding.
6. Review DMARC aggregate reports before moving from monitoring to enforcement.
7. Add portable D1 exports and a repeatable isolated restore drill; Time Travel bookmark capture is not enough.
8. Resolve the OEnd CodeQL SARIF upload failure and require successful code-scanning publication before marking the security workflow green.
9. Keep Cloudflare automation on dedicated least-privilege tokens; the current connected OAuth identity is Super Administrator-level and cannot read/manage API tokens through its current OAuth scope. Do not place that personal account access into a Worker.

This document records observed evidence and remaining work. It does not certify that all products are production-ready or that every Cloudflare feature is enabled.
