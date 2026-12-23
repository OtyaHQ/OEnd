# One Otya brand and a simpler business platform

Decision date: 2026-12-22. This is a target architecture, not a certification of deployment or resource deletion.

## Product and visual standard
- Exactly two application products: Otya (public shop, website and customer experience) and Atlas (private operations for Otya company members). OtyaHQ is the developer organization. O, OEnd, OID, OBackup, communications and provider adapters are internal services, and OWeb/Space/OHub are supporting web surfaces, not additional application products.
- One approved orbital Otya master icon across active experiences: existing first-party, checksum-pinned website artwork and the exact approved original Android asset. Product titles differentiate function. Retain distinct media artwork only on clearly marked legacy recovery surfaces.
- Brand navy #08265C, blue #1677FF, cyan #00BDEB; readable high-contrast action blue, neutral backgrounds, consistent type, spacing, touch targets, focus states and restrained motion. Colors alone must not convey security, payment or error state. Keep light/dark modes readable.
- Customer paths: services, account, help. Staff paths: role-appropriate daily operations, inventory, sales/receipts, reconciliation, people and settings. O enters Atlas only through a separately authorized owner workspace; regular employees, customer accounts and user-supplied role flags never grant owner access. Owner tools are not public navigation. Never expose a company or financial control merely by showing a client-side card.

## Repository target
Three active repositories: OEnd (shared platform, public informational website and native Otya Client), Atlas-Otya (private staff web and business service), .github (organization standards). Omy becomes a read-only archive only after dependency/retention/recovery acceptance. Do not repurpose Omy's native app identity. Existing source slugs/API paths/runtime IDs remain until deliberate migration.

## Infrastructure consolidation principles
Retain separate production identity, shared gateway/application, private company operations and privileged owner data; keep identity/company staging isolated. Public brand assets are separated from recovery storage. Retire legacy media-only databases, object storage and queues only after dependency assessment, retention decisions, verified portable backups, restore rehearsal, telemetry, installed-client compatibility and successful rollback drill. Keep staging and backup isolation even when fewer resources are possible. Infrastructure inventory and account identifiers stay private; document live counts separately from targets.

Avoid duplicate deployments, unused resources, and unnecessary new vendors. Use private service bindings rather than additional public endpoints. Keep provider credentials, billing and callback validation server-side; no client secrets, no live payment or messaging provider activation without independent acceptance. Keep provider-dependent settlement and UNKNOWN outcomes distinct from internal recording. Security and data ownership take precedence over resource count.

## Release gates
Use reviewed commits, regression tests, access-boundary and dependency audits, mobile and accessibility checks, deployment smoke tests and rollback readiness. A code merge does not certify production. A successful retirement notice does not authorize data destruction. Preserve any historical financial, identity, recovery or legally required records.

## Two-app migration and service placement

- Otya Client: the only supported APK; customer services, requests, receipts, optional account and support. The website is informational; no customer web login or dashboard. No customer wallet, wallet funding, stored balance, peer-to-peer transfers, personal transaction history, or customer-operated cash-out. Provider acceptance for Otya agency activity never changes that product boundary.
- Atlas: retail, inventory, workforce, finance, agency desk, reconciliation, reports and contextual O assistance for authorized staff and customers plus a separately authorized owner entry point. O remains an isolated runtime and approval boundary. Do not combine owner grants with ordinary Atlas membership; retain owner MFA, device enrollment, step-up, audit and action approvals. Existing owner client remains a controlled internal recovery path until parity and rollback are verified; retire its separate distribution only after that gate.
- Agency operations belong to Atlas: cash-in/out, provider-specific float and physical drawer, independently verified status, receipts, commissions and daily reconciliation. Separate retail tender, merchant collections, agent float, settlement and treasury. MTN, Airtel, Quickteller and biller adapters must be individually accepted and disabled until approved. No real payments, raw customer PINs, OTPs, or unverified fee claims.
- OEnd/OID, OBackup, communications and payment connector remain internal, with reviewed APIs, independent records, minimum permissions and audit. Public information and OHub docs support the two experiences without customer web sign-in or separate native apps.
- Do not change installed package IDs, remove recovery paths or migrate production data just to reduce app count. Validate owner access, sign-in, action approval, cash/float integrity, failure states, reconciliation and backup restore before release.
