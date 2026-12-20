# Otya ecosystem — Public Ecosystem Service Map

This page describes the intended roles of Otya products for developers, partners and customers. It excludes private infrastructure details, credentials, customer records and administrative endpoints.

## One connected ecosystem

The Otya ecosystem is a connected family of products and internal services. Opoint is a business-application distribution, not a shared multi-customer SaaS: the existing Otya-operated profile remains private, while future standalone installs are isolated per customer company with customer-owned infrastructure and data. Shared identity or navigation does not mean every service shares all data. Legal ownership and registration details are intentionally not stated on this product map.

| Product/service | Public purpose | Integration principle |
|---|---|---|
| **Otya ecosystem** | Unified experience across the Otya family | Consistent identity, design and service discovery |
| **OWeb** | Authenticated Opoint browser workspace for Otya's current profile and future customer-owned installs | Same-origin browser client/BFF; Opoint owns business data and authorization. The public corporate website remains on the current OEnd asset route. |
| **Otya End** | Backend-only API gateway and shared integration layer | Owns versioned API contracts, private service orchestration, webhooks and shared server-side capabilities; no public website UI |
| **Opoint** | Business application for workforce, retail, inventory and agency operations; not a shared multi-customer SaaS | Existing Otya-operated profile remains private; future standalone installs are isolated per customer company with customer-owned data/providers. Financial execution remains gated behind partner approval and reconciliation. |
| **Omy Play** | Media and entertainment product for audio/video, private media and device-to-device sharing | Core playback remains useful offline; account/cloud features are optional |
| **Leo / O** | Private owner-facing AI coordinator | Owner-only tools stay private and require server-side authorization |
| **OHub** | Public developer and partner information | Publish safe docs, integration guidance and public release information; separate from the OWeb Opoint browser workspace |
| **Resend** | Transactional email delivery and event visibility | Email integration is server-side; secrets and private delivery payloads stay protected |
| **Payment partners** | Approved provider rails for agency services | Provider adapters are replaceable; status is confirmed by trusted provider evidence, not UI optimism |

## Mobile-money agency readiness

Mobile-money agency operations are a core Opoint business capability. The intended workflow includes cash-in/cash-out, airtime/data and bill-payment requests, cash and provider-float tracking, commissions, receipts, transaction history and reconciliation.

Provider integrations must remain behind a consistent adapter contract so providers can be added or replaced without rewriting the business application. Interswitch Marketplace Routing and Quickteller Business are separate products with distinct API contracts; neither should be treated as an alias for the other. Airtel Money and MTN Mobile Money are separate provider integrations as well.

A service must not display a transaction as successful until the provider's trusted response/status has been verified. Timeouts can leave a transaction pending or unknown and require reconciliation before retrying. Public documentation does not imply any payment integration is currently live or approved.

## Hybrid AI and automation

Leo may coordinate cross-product health checks, repository changes, incident analysis, documentation, release preparation and approved workflows. Product data remains under the relevant product's authorization boundary. High-impact actions such as production releases, permission changes, destructive operations and money movement require explicit authorization and post-action verification.

## Frontend and backend access

The canonical architecture index is maintained in [OEnd](https://github.com/OtyaHQ/OEnd/blob/main/docs/architecture/README.md). It is the source of truth for service boundaries, website extraction, API routing, identity integration and operational migration gates.

- Web browsers call OWeb same-origin routes only. The current Otya ecosystem profile can route privately through OEnd; standalone customer installs route through that customer's Opoint API and local identity boundary.
- Native clients use one public API hostname and one versioned OEnd contract.
- OEnd routes to OID and product-domain services privately. Product Workers and databases are not exposed to browsers.
- Routine site content—navigation, page sections, product cards, announcements, FAQs, downloads and SEO metadata—should be versioned and published dynamically without a code deployment.
- Website content editing must have validation, review/publish permissions, audit history, cache invalidation and rollback.

## Integration guidance for developers

- Prefer documented versioned APIs and explicit service ownership.
- Use least-privilege service identities and short-lived credentials.
- Validate identities and product roles on the server.
- Use idempotency keys for retryable writes.
- Define timeouts, retries, duplicate handling and observable error states.
- Keep user data and financial records out of public examples and public CI logs.
- Treat a successful build as engineering evidence, not proof of production readiness.
- Preserve existing public links, app IDs and API paths until a reviewed migration is approved.

## Status and accuracy

This is a statement of product roles and intended integration principles, not a live service-health dashboard. Refer to the official status surface for current availability, and do not infer that an integration is live merely because it is listed here.
