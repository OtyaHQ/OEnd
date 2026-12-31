# Current Otya product scope

**Current decision: 29 December 2026.** The [ecosystem naming standard](architecture/ECOSYSTEM_NAMING_STANDARD.md) and [live platform registry](architecture/platform-runtime-registry.json) govern active naming and ownership.

- **Otya Client** is the customer Android application (`com.otya.client`). Its official verified downloads and company information belong on the Otya website, `otya.site`. No verified release is currently published.
- **Atlas** is the private staff and management workspace (Atlas Web). Its production API retains the existing `opoint` compatibility identifier. Restricted staging is not production acceptance.
- **Otya ID** is the shared identity authority. OEnd is the central API gateway; O is shared internal ecosystem intelligence; OBackup is recovery. None is an additional customer-facing product.
- Otya is not a wallet or stored-value service. Otya may collect payments for its own retail goods through verified merchant channels; retail collections remain disabled until merchant authorization, idempotency, reconciliation and operational acceptance. Mobile-money agency cash-in/out, bills, airtime and data are performed on official agent SIMs, phones or provider portals. Atlas records and reconciles them without direct agency execution.
- Retired media, OPoint and OWeb terms belong only in compatibility, historical evidence and existing technical paths; do not advertise a retired product or rename immutable identifiers without a validated migration.

The coordinated v1.0.0 release covers the entire ecosystem, including shared identity, gateway, intelligence, communications, financial controls, infrastructure and recovery. Retired product pages are not active features. Old routes fail closed and historical records remain governed by retention and recovery controls.

This replaces the former media-focused scope statement. It records product direction, not an assertion that all features have passed production acceptance.
