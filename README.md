# Otya End

**OEnd** is the shared application edge, API gateway and integration layer for **Otya OS** and its connected products.

It serves the Otya web properties and is the single public API entry point. Product services, identity, data stores and provider credentials remain behind this edge; the browser does not address those internal services directly.

## Product boundaries

- **Otya OS** — the unified platform and shared experience.
- **Otya End** — shared application edge, web delivery, backend-for-frontend (BFF), API gateway and integrations.
- **Opoint** — the public-facing physical shop brand in Mbirizi, Uganda and the retail/business application; customer-facing shop pages and signage use Opoint.
- **Opoint** — owns its shop operations, retail, inventory and mobile-money agency workflows. Its financial ledgers remain isolated in its own data store.
- **Omy Play** — local-first music and video. Core playback must remain available without the backend. It uses the same OID person account as other Otya products; media display and creator names are product profiles, not duplicate logins.
- **OHub** — public developer and partner documentation. Private infrastructure and credentials do not belong there.
- **O** — the private owner-facing AI coordinator and intelligence workspace. Privileged execution stays server-side and approval-gated.

Legacy repository slugs, API paths and database identifiers may remain where required for compatibility. Do not rename or delete a deployed resource solely to make its name match the product label.

## Shared responsibilities

- OID identity, session and account-security services. See [Identity, product profiles and official social channels](docs/architecture/IDENTITY_PRODUCTS_AND_SOCIAL_CHANNELS.md) for the single-account and product-persona contract.
- Server-side authorization and product-scoped service contracts.
- Transactional email through the existing Resend integration.
- Omy Play release delivery and supporting APIs.
- O owner intelligence, support, incidents and approved actions.
- Secure recovery, audit trails, monitoring and operational readiness.
- Private service-to-service integration between ecosystem products.

## Engineering and safety principles

- One shared identity, with product-specific authorization and data ownership.
- One public API entry point; browser applications use same-origin server routes rather than calling internal product services.
- Native applications use the public gateway only. They never call databases, internal Workers or providers directly.
- No browser-supplied roles, provider secrets, or trusted identity claims.
- No cross-product direct writes to another product's database.
- Financial operations must be idempotent, atomic, auditable and reconciled.
- Unknown provider outcomes remain UNKNOWN until independently confirmed.
- Email and internal service routes require server-side secrets and bounded permissions.
- AI can prepare and recommend actions; privileged execution requires explicit authorization.
- Production migrations, deployments, DNS changes, secret rotation and payment-provider activation require explicit authorization and a reviewed recovery plan.
- Preserve user data, local-first guarantees and existing compatibility contracts.

## Runtime and API boundaries

OEnd is the public application edge and API gateway. Product-specific services remain behind private service-to-service bindings. Public clients should not need to know how many internal services exist or where their data is stored.

The current public API hostname is `api.otya.site`. Authentication and product capabilities are grouped under one versioned API contract rather than separate product-specific API hosts. The recommended access model, compatibility rules and migration gates are documented in [Single public entry point and controlled runtime consolidation](docs/architecture/SINGLE_PUBLIC_ENTRY_POINT_AND_RUNTIME_CONSOLIDATION.md).

Internal runtime inventories, private resource identifiers, security-boundary diagrams and recovery procedures belong in private operations documentation, not this public README.

## Production and compatibility

GitHub is the source of truth for code and review. Cloudflare is the runtime and data platform. Resend is the shared transactional email provider. Provider-specific financial integrations remain disabled until their exact Uganda contracts, credential custody, callback verification, reconciliation and compliance requirements are approved.

Merging source code is not a production deployment. The production deployment workflow remains explicitly approval-gated. Never apply a D1 migration to a remote database just because it exists in the repository.

## Public information

- Otya: https://otya.site
- Developer documentation: https://github.com/OtyaHQ/OHub
- OHub: https://github.com/OtyaHQ/OHub

Keep customer-facing product documentation on the official public surfaces. Do not publish secrets, private endpoints, internal infrastructure inventories, customer records, recovery material, signing keys or administrative procedures here.

## Security and licensing

Report vulnerabilities privately through [SECURITY.md](SECURITY.md). This repository contains proprietary Otya backend software and infrastructure; use is governed by [LICENSE](LICENSE).

---

**OEnd · Otya OS**
