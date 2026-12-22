# Business-focused Otya product direction

- **Otya**: public customer experience, starting with the mobile-friendly existing web service at /apps. No online checkout, payment initiation or unverified native application claim.
- **Atlas**: private company operations, using the existing OPoint workspace, permissions, transactions and data contracts. Visible name changes are separate from runtime IDs; keep the existing backend/API and membership identifiers stable during migration.
- **OtyaHQ**: developer identity. OID and OEnd continue as shared identity and backend services.
- **Omy Play**: planned retirement. Preserve legacy support, privacy and deletion paths, signed releases, data and recovery until an audited dependency and retention review allows decommissioning. Do not repurpose its Android package identity.

Release gates: CI, authorization and membership-boundary regression, mobile/accessibility check, production smoke checks and rollback readiness. New native customer distribution requires a distinct application identity and separate data scopes. No provider funding or destructive infrastructure change is part of this stage.
