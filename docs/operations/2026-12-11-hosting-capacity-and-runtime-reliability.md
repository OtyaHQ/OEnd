# Otya hosting capacity and runtime reliability snapshot

**Observed:** 2026-12-11  
**Scope:** Cloudflare account inventory, D1 usage, Workers observability, Queue/R2 activity and OEnd issue telemetry.  
**Method:** read-only API and analytics queries. Metrics marked estimated or sampled must not be treated as exact billing measurements.

## Decision summary

The current recorded workload does not justify moving Otya to Supabase or AWS for capacity. Keep Cloudflare as the default while confirming the actual Workers subscription. The immediate issue is not infrastructure scale: OEnd has an active Telegram bot credential rejection that repeats on a five-minute schedule. A code-only circuit-breaker fix is prepared in [PR #434](https://github.com/OtyaHQ/OEnd/pull/434); it is not deployed and does not replace the need to correct the secret.

## Live resource inventory

The read-only inventory returned:
- 6 Workers: `o`, `obackup`, `oend`, `oid`, `omy`, `opoint`.
- 8 current D1 databases.
- 6 R2 buckets.
- 6 Queues and 1 Durable Object namespace.
- Existing Workers, Queues, R2, D1 and observability products remain in Cloudflare.

The database inventory is authoritative for the currently listed D1 resources. Usage analytics can retain records for database IDs that were removed, renamed or used for staging/restore verification.

## D1 usage

The 30-day D1 insights window (2026-11-11 to 2026-12-11) returned these usage figures for the eight databases present in the current resource inventory:

| Current D1 database | Queries | Rows read | Rows written |
|---|---:|---:|---:|
| `otya-id-db` | 9,366 | 7,632 | 408 |
| `otya-auth-db` | 7,553 | 5,601 | 0 |
| `otya-end-db` | 3,984 | 285,388 | 16,198 |
| `otya-store-db` | 1,522 | 3,847,526 | 113 |
| `opoint-prod-db` | 836 | 50,686 | 692 |
| `omy-prod-db` | 294 | 3,912 | 69 |
| `omy-play-prod-db` | 271 | 3,567 | 69 |
| `o-prod-db` | 205 | 2,581 | 51 |
| **Total for current eight** | **24,031** | **4,206,893** | **17,600** |

The same 30-day endpoint returned 19 database identifiers in total. The 11 additional identifiers include staging and restore-verification names and are not part of the current eight-database inventory. Do not treat that historical usage list as 19 live databases.

The most recent 24-hour D1 usage window returned 374 queries, 3,138 rows read and 6 rows written across the current eight databases. The current eight database files total about 35.1 MiB according to the D1 inventory API. This is comfortably below the published Free D1 read/write/storage allowances in aggregate; daily peaks still need monitoring because 30-day totals can hide a single high-use day.

## Workers and observability

The Workers Observability usage endpoint reported **81,800 events** over 30 days:
- 44,500 `cloudflare-workers` events.
- 28,000 `real-time-issues` events.
- 9,300 OpenTelemetry (`otel`) events.

These are observability event counts, not billable Worker request counts. OEnd accounted for approximately 33,500 events across those datasets. The events should be used to assess runtime reliability, not to infer the invoice.

A separate seven-day Workers invocation query estimated about 40,759 OEnd fetch invocations and 2,260 scheduled invocations. The reported average CPU time for OEnd fetch activity was about 28.8 ms. The 5xx cluster was concentrated on 2026-12-06; occurrence details for the related failures show requests for database/archive-like paths, consistent with automated scanning rather than normal application routes. The latest daily bucket on 2026-12-11 showed no OEnd 5xx events in that query. These invocation values are analytics estimates and should not be used as exact traffic or billing totals.

## Queues and R2

All six currently listed Queues reported zero pending backlog at the time of inspection. The seven-day Queue analytics query returned no queue operation events. The `otya-release-events` queue still has an R2 producer and no consumer; preserve the existing safety gate until its idempotent release-intake consumer is implemented and tested.

Seven-day sampled R2 analytics estimated a low volume of object operations across the six buckets. It did not provide a reliable total stored-byte figure. R2 storage consumption and billable operations therefore remain unverified without the billing usage data or a separate storage metrics source.

## OEnd reliability findings

Cloudflare Observability returned 15 active OEnd issues and 13,071 active occurrences at the time of review. The largest active issue was:

- **Telegram bot authorization:** `getWebhookInfo` returns HTTP 401 / API error 401.
- The most recent occurrences on 2026-12-11 were scheduled invocations on `*/5 * * * *`, matching the OEnd five-minute Telegram webhook self-heal.
- The issue had 5,241 recorded occurrences. The source code confirmed that the self-heal retried Telegram on each scheduled run without pausing after a rejected credential.
- The bot token is held in Cloudflare Secrets Store as `TELEGRAM_BOT_TOKEN`. Its value was not read, logged or changed.

A separate historical issue group recorded the OpenNext request-lifecycle error “promise created by a request that has since ended”, with observed requests targeting database and archive-looking filenames. Seven CPU-limit occurrences were also associated with such probe-like paths, last observed on 2026-12-06. These are not evidence that Otya's payment ledger or D1 store is over capacity, but the routing behavior should be reviewed so obvious sensitive-file probes are rejected cheaply and safely.

Low-risk vulnerability-scan detections were also present. Treat them as security-review signals, not confirmed compromise.

The Telegram retry-suppression change is proposed in [OEnd PR #434](https://github.com/OtyaHQ/OEnd). It stores only a SHA-256 token fingerprint in KV, stops repeated scheduled calls while the same rejected token remains, resumes when the token changes, and allows an authenticated administrator to force a new check. It has not been deployed. After the code is reviewed and deployed, the owner must verify and rotate the `TELEGRAM_BOT_TOKEN` value through the approved secret process. Rotating the token is not part of the source PR.

## Billing and plan verification blocker

The Cloudflare connection's granted OAuth scopes include account, Workers, D1, R2, Queues and observability reads but do **not** include `billing:read`.

The following read-only endpoints returned HTTP 403:
- Account subscriptions.
- Account billing usage.
- Pay-as-you-go billable-usage information.

The API explicitly requires **Billing Read** (`billing:read`) for the subscription and billing endpoints. The current app permission setting does not grant that OAuth scope. Reconnecting the same credential with the same scopes will not resolve the 403.

To confirm the actual Free/Paid tier and invoice, re-authorize the Cloudflare connection with the read-only Billing Read scope. Do not grant Billing Write for this task. Until then, the exact subscription, R2 stored bytes and product-level billable quantities remain unconfirmed.

## Hosting decision

The observed D1, Queue and telemetry activity is small enough that it does not justify introducing Supabase or AWS for capacity today. Maintain Cloudflare as the primary hosted platform, and use the published Workers Paid plan as the first scale step only if the account is currently Free and the measured bill supports it.

Reopen Supabase for a specific PostgreSQL requirement. Reopen AWS or an Otya-owned Linux host for a demonstrated persistent compute or provider fixed-IP requirement. Do not migrate authoritative data or dual-write merely to add a second cloud.

## Actions and status

1. **Billing Read:** owner action required to verify subscription and charges. No subscription was changed.
2. **Telegram 401:** code fix prepared in PR #434; secret correction required after reviewed deployment. No secret was modified.
3. **Gateway provider egress:** still blocked on Zero Trust/Gateway proxy readiness; no egress probe deployed.
4. **Portable backup/restore:** remains an open recovery certification gate.
5. **Supabase/AWS:** no account or resources created; no data moved.

This document records a point-in-time observation. Refresh after the next accepted production deployment, credential correction or billing permission update.
