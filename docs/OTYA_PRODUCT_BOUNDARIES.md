# Otya product boundaries

Current source of truth: [Product boundaries and Python adoption standard](architecture/PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md) and [architecture index](architecture/README.md).

Otya is the umbrella brand, not an alternative name for Omy Play. Omy Play is the public worldwide media application; core local playback and library access must work offline and signed out. OPoint/OWeb are for Otya's company and explicitly authorized staff only. O is private owner operations; OEnd, OID and OBackup are shared platform services with separate runtime permissions. Space is the account interface, not a separate identity authority. The corporate site and OHub provide public information, not public company application access.

Maintain four repositories: OEnd, Omy, OPoint and .github. Repository consolidation must not merge credentials, role boundaries, data stores or service identities. Retain deployed URL and application-ID compatibility until proven safe to retire.

Use product-specific authorization with OID identity, not public signup as a grant of company access. Provider and administrative operations require separate verification and approval.
