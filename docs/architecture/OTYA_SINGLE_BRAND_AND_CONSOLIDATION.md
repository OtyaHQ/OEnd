# One Otya brand and a simpler business platform

Decision date: 2026-12-22. This is a target architecture, not a certification of deployment or resource deletion.

## Product and visual standard
- Otya: public shop, website, and customer experience. Atlas: private operations for company members. OtyaHQ: developer organization, not a second customer brand.
- One approved orbital Otya master icon across active experiences: existing first-party, checksum-pinned website artwork and the exact approved original Android asset. Product titles differentiate function. Retain distinct media artwork only on clearly marked legacy recovery surfaces.
- Brand navy #08265C, blue #1677FF, cyan #00BDEB; readable high-contrast action blue, neutral backgrounds, consistent type, spacing, touch targets, focus states and restrained motion. Colors alone must not convey security, payment or error state. Keep light/dark modes readable.
- Customer paths: services, account, help. Staff paths: role-appropriate daily operations, inventory, sales/receipts, reconciliation, people and settings. Owner tools are not public navigation. Never expose a company or financial control merely by showing a client-side card.

## Repository target
Three active repositories: OEnd (shared platform and customer web; place future native customer application in its own application directory), OPoint (Atlas staff clients and business service), .github (organization standards). Omy becomes a read-only archive only after dependency/retention/recovery acceptance. Do not repurpose Omy's native app identity. Existing source slugs/API paths/runtime IDs remain until deliberate migration.

## Infrastructure consolidation principles
Retain separate production identity, shared gateway/application, private company operations and privileged owner data; keep identity/company staging isolated. Public brand assets are separated from recovery storage. Retire legacy media-only databases, object storage and queues only after dependency assessment, retention decisions, verified portable backups, restore rehearsal, telemetry, installed-client compatibility and successful rollback drill. Keep staging and backup isolation even when fewer resources are possible. Infrastructure inventory and account identifiers stay private; document live counts separately from targets.

Avoid duplicate deployments, unused resources, and unnecessary new vendors. Use private service bindings rather than additional public endpoints. Keep provider credentials, billing and callback validation server-side; no client secrets, no live payment or messaging provider activation without independent acceptance. Keep provider-dependent settlement and UNKNOWN outcomes distinct from internal recording. Security and data ownership take precedence over resource count.

## Release gates
Use reviewed commits, regression tests, access-boundary and dependency audits, mobile and accessibility checks, deployment smoke tests and rollback readiness. A code merge does not certify production. A successful retirement notice does not authorize data destruction. Preserve any historical financial, identity, recovery or legally required records.
