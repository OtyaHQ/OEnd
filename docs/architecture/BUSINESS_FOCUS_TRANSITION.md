# Business-focused Otya product direction

- **Otya**: public customer experience, starting with the mobile-friendly existing web service at /apps. No online checkout, payment initiation or unverified native application claim.
- **Atlas**: private company operations, using the existing OPoint workspace, permissions, transactions and data contracts. Visible name changes are separate from runtime IDs; keep the existing backend/API and membership identifiers stable during migration.
- **OtyaHQ**: developer identity. OID and OEnd continue as shared identity and backend services.
- **O**: internal owner intelligence service, exposed within a future owner-only Atlas module after parity and security validation. OBackup, communications and provider adapters remain internal; Space/OHub are supporting web surfaces. Do not distribute a third application as an active product.
- **Mobile Money**: Atlas agency operations, distinct from retail and merchant payments; read-only history first, approved agency records and provider-specific cash-in/out, float, reconciliation and fees only after tested and authorized. No real payment execution is authorized.
- **Omy Play**: discontinued; controlled retirement of technical and historical assets. Preserve legacy support, privacy and deletion paths, signed release evidence, data and recovery until an audited dependency and retention review allows decommissioning. Retired media gateway, bookmark and equalizer routes must return 410 without touching product bindings or databases. Recovery pages must not load a download client. Do not repurpose its Android package identity.

Release gates: CI, authorization and membership-boundary regression, mobile/accessibility check, production smoke checks and rollback readiness. New native customer distribution requires a distinct application identity and separate data scopes. No provider funding or destructive infrastructure change is part of this stage.
