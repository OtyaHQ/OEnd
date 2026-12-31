# Otya product boundaries

Current authority: [Otya v1 system contract](V1_SYSTEM_CONTRACT.md), [current scope](OTYA_CURRENT_SCOPE.md), and [architecture index](architecture/README.md).

Otya Client serves customers of Otya; Atlas is the private operational workspace of the same company. The official website is informational and distributes only verified releases. OID owns identity, OEnd owns gateway and integrations, O provides shared intelligence within verified roles, and OBackup owns recoverability. These are capabilities of the single ecosystem, not separate products.

Maintain the three existing source repositories, OEnd, Atlas-Otya and .github. Consolidate code and common contracts, not credentials or unrestricted data access. Preserve existing technical IDs, historical records, and audit evidence through reviewed migrations. Retired public services must fail closed without reaching a datastore or restoring obsolete functionality.

Use product-specific authorization with OID identity. Public signup never grants company access. Provider and administrative operations require separately verified authority.
