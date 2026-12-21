# Otya product quality and operating standard

Reviewed 2026-12-21. Apply these patterns to the four-repository, single-company ecosystem. This is a prioritization and acceptance standard, not a statement that the products have passed all gates. Design original Otya experiences; do not copy third-party interfaces.

| Reference | Pattern adapted for Otya | Evidence needed before acceptance |
| --- | --- | --- |
| [Google Cloud Well-Architected Framework](https://docs.cloud.google.com/architecture/framework) | Reliability, security, cost, performance, and operational excellence together; use scoped workload identities | Per-service health, alerts, cost inventory, restore drill, deployment and rollback evidence |
| [OWASP ASVS session defenses](https://cornucopia.owasp.org/taxonomy/asvs-5.0/07-session-management/05-defenses-against-session-abuse) | Reauthenticate for sensitive actions, revoke sessions, and authorize each operation | Real sign-in and recovery, owner transfer, revocation, and negative access tests |
| [Shopify POS permissions](https://help.shopify.com/en/manual/your-account/users/roles/permissions/pos-permissions) | Staff job roles, separate approval for high-risk actions, audit attribution | OPoint cashier, supervisor, owner and branch journeys; refunds, cash counts, inventory and ledger integrity |
| [Stripe webhook guidance](https://docs.stripe.com/webhooks) | Verify callback authenticity, handle replay and duplicates, reconcile ambiguous outcomes | Quickteller sandbox and separately authorized live acceptance; explicit provider states, fees, reconciliation and audit trail |
| [Android offline-first architecture](https://developer.android.com/topic/architecture/data-layer/offline-first) | Local source of truth, work without network for appropriate operations | Omy playback, library, private files and transfer tested signed out, offline and on real low-memory devices; OPoint offline drafts never imply confirmed money movement |

## Priority and ownership

1. **Identity and security (OID/OEnd).** Fix duplicate messages, enrollment loops, session recovery, verified owner handover, and SMS/email delivery evidence. Do not grant private company access from public consumer signup.
2. **Business operations (OPoint/OWeb).** Test actual cashier, owner and staff workflows. Use one authoritative business API; retain alternate browser clients until the selected client has parity, acceptance and rollback. Keep financial rules on the server.
3. **Private engineering and operations assistant (O).** Show what has actually been checked; distinguish proposal, authorization, execution and unconfirmed outcomes. Keep explicit action-bound approval for external writes and preserve audit evidence. Read-only diagnostics and suggestions must not be treated as authority to change production, send communications or move funds.
4. **Public media (Omy Play).** Prioritize fast startup, reliable playback, accessibility, offline reliability and privacy over additional cloud features. Measure actual device performance and regressions.
5. **Platform (OEnd/OBackup).** Track service health, dependency upgrades, recovery, operational cost and release compatibility. Keep only the four source repositories; do not merge services or delete data just to reduce resource count.
6. **Brand and navigation.** Use the verified master assets, consistent product names, clear public/private entry points and accessible responsive interactions. Do not publish unverified logo assets or claim unreleased capabilities.

## Release gates

- CI tests, build, static analysis and dependency checks must pass for the exact commit.
- Stage real journeys with synthetic/test data and test negative paths, timeouts and retries.
- For payment and identity changes, verify provider acceptance and behavior, not just HTTP health.
- Production rollout is scoped to the affected runtime, with known rollback and recovery.
- Record the deployed commit, release verification and any outstanding real-device/user acceptance. Never infer that a successful build or smoke test proves every feature works.
