# Current Otya product scope

**Current decision: 28 December 2026.** The [ecosystem naming standard](architecture/ECOSYSTEM_NAMING_STANDARD.md) and [live platform registry](architecture/platform-runtime-registry.json) govern active naming and ownership.

- **Otya** is the customer Android application (`com.otya.client`). Its official verified downloads and company information belong on the Otya website, `otya.site`. No verified release is currently published.
- **Atlas** is the private staff and management workspace (Atlas Web). Its production API retains the existing `opoint` compatibility identifier. Restricted staging is not production acceptance.
- **Otya ID** is the shared identity authority. OEnd is the central API gateway; O is private owner intelligence; OBackup is recovery. None is an additional customer-facing product.
- Otya is not a wallet or stored-value service. Retail and authorized external payment providers remain subject to verified merchant authorization, idempotency, reconciliation and operational acceptance. Real payment execution stays disabled until separately approved.
- Retired media, OPoint and OWeb terms belong only in compatibility, historical evidence and existing technical paths; do not advertise a retired product or rename immutable identifiers without a validated migration.

This replaces the former media-focused scope statement. It records product direction, not an assertion that all features have passed production acceptance.
