# Business-focused Otya product direction

- **Otya**: public informational website and optional native Otya Client APK. No customer web login, dashboard, wallet, balance, top-up, peer-to-peer transfer or unrelated mobile money history. No online checkout or payment initiation in this stage.
- **Atlas**: private company operations, using the existing OPoint workspace, permissions, transactions and data contracts. Visible name changes are separate from runtime IDs; keep the existing backend/API and membership identifiers stable during migration.
- **OtyaHQ**: developer identity. OID and OEnd continue as shared identity and backend services.
- **O**: shared contextual intelligence service for public help, own-account customer support, authorized staff workflows and separately protected owner actions. OBackup, communications and provider adapters remain internal; Space/OHub are supporting web surfaces. Do not distribute a third application as an active product.
- **Mobile Money**: Atlas agency operations, distinct from retail and merchant payments; read-only history first, approved agency records and provider-specific cash-in/out, float, reconciliation and fees only after tested and authorized. No real payment execution is authorized.
- **Omy Play**: planned retirement. Preserve legacy support, privacy and deletion paths, signed releases, data and recovery until an audited dependency and retention review allows decommissioning. Do not repurpose its Android package identity.

Release gates: CI, authorization and membership-boundary regression, mobile/accessibility check, production smoke checks and rollback readiness. New native customer distribution requires a distinct application identity and separate data scopes. No provider funding or destructive infrastructure change is part of this stage.
