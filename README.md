# OEnd

**OEnd** is the shared backend, identity integration, Otya Client source and public information/download website source for Otya. Otya Client is the public customer experience; **Atlas** is the private business operating system for Otya's own company. These are the only two application products. OtyaHQ maintains both; O is shared internal ecosystem intelligence, not a third distributed product.

Atlas is the private staff and management application (Atlas Web). OWeb is the historical implementation name for the private OPoint browser workspace (Atlas). It uses the existing OPoint API and a same-origin session/BFF, never direct database access. Retired consumer-media routes return a neutral HTTP 410 response; historical business and account records remain protected. The corporate website at otya.site remains on its existing OEnd asset route; it is separate from the private company workspace.

OEnd owns the public API gateway at `api.otya.site`, identity/product integrations, shared server-side capabilities, webhooks, notifications and internal service contracts.

**Otya Communications** is the shared user-visible sender identity for official ecosystem email and approved notifications. OID/OEnd centralize provider credentials, templates, consent and delivery orchestration; product services remain responsible for their event meaning and recipient authorization. The canonical rules are in [Otya Communications Standard](docs/architecture/COMMUNICATIONS_STANDARD.md).

## Three active repositories

O, OWeb and OHub source and validation workflows reside in [`apps/o`](apps/o), [`apps/oweb`](apps/oweb) and [`docs/ohub`](docs/ohub) respectively. This source consolidation does not change runtime ownership, deployed endpoints, data boundaries or active release channels. The active repositories are `OtyaHQ/OEnd`, `OtyaHQ/Atlas-Otya` and `OtyaHQ/.github`. Retired media source and identifiers remain compatibility-only until reviewed recovery and retirement gates pass. The earlier [four-repository migration and cutover gates](docs/architecture/REPOSITORY_CONSOLIDATION.md) remain historical implementation context. See [single-brand and consolidation direction](docs/architecture/OTYA_SINGLE_BRAND_AND_CONSOLIDATION.md).

The coordinated [Otya v1.0.0 system contract](docs/V1_SYSTEM_CONTRACT.md) defines the release scope for all supporting services and both applications.

Use the [current ecosystem naming and branding standard](docs/architecture/ECOSYSTEM_NAMING_STANDARD.md) for display names versus immutable implementation identifiers. Customer push credentials follow the [Otya Client Firebase setup](docs/operations/OTYA_CLIENT_FIREBASE_SETUP.md).

## Product boundaries

- **Otya Client** — the sole planned customer Android application, in `apps/otya-client`. The public website provides information, support and verified client downloads; it is not the customer application.
- **Atlas Web (OWeb)** — private staff and management website; OWeb is an implementation name, not a separate application product; uses the same OID and OPoint authorization boundary.
- **OEnd** — backend-only API gateway, shared business/application services, integrations, notifications and service orchestration.
- **OID** — shared person identity, account security and sessions.
- **Atlas** (legacy Opoint runtime) — private retail, workforce, inventory and agency operations for Otya.
- Retired non-business media features are excluded from v1.0.0. Preserve historical records and retain necessary account support without advertising discontinued products.
- **O** — shared internal AI service for authorized ecosystem workflows, with a separately protected privileged owner entry point. Keep the legacy owner client available for verified recovery during migration; no new standalone product distribution. Privileged execution stays server-side and approval-gated.
- **OBackup** — isolated backup and recovery operations.
- **OHub** — public developer and partner documentation. The corporate Otya website is separate from OWeb and remains served by the current OEnd asset path until its own source/runtime decision.

Legacy repository slugs, API paths and resource identifiers may remain where required for compatibility. Do not rename or delete a deployed resource solely to make its name match the product label.

## Client access contract

- Atlas Web staff call same-origin routes in the historical OWeb implementation. Its BFF may call OEnd privately through a Cloudflare Service Binding.
- Native Otya apps use `https://api.otya.site/v1/*`.
- OEnd routes approved requests to private OID and product services. Public OID signup is not company enrollment.
- Product Workers, databases, object storage, email services and payment providers are never called directly from browser code.
- The public API uses one versioned contract and product route groups, rather than separate API hosts for every product.
- Existing paths remain as compatibility aliases until installed clients and request telemetry demonstrate that removal is safe.

## Engineering and safety principles

- One person identity, with product-specific authorization and data ownership.
- No browser-supplied roles, provider secrets, or trusted identity claims.
- No cross-product direct writes to another product's database.
- Financial operations must be idempotent, atomic where possible, auditable and reconciled. Retail collection is for Otya's own goods only; agency, bill, airtime and data execution stays on authorized external agent channels.
- Unknown provider outcomes remain UNKNOWN until independently confirmed.
- Email and internal service routes require server-side secrets and bounded permissions.
- AI can prepare and recommend actions; privileged execution requires explicit authorization.
- Production migrations, deployments, DNS changes, secret rotation and payment-provider activation require reviewed change control, recovery and post-change verification.
- Preserve user data, local-first guarantees and existing compatibility contracts.

## Dynamic website and application content

Atlas Web renders the private company workspace, not the public corporate website. OWeb and Opoint are historical implementation identifiers. It displays company, branch, staff and operational information returned by the OPoint API after server-side company membership and role authorization. Otya controls the website host, session/BFF and API endpoint. Do not put company business rules, financial calculations or persistent data access into browser JavaScript.

The public Otya corporate site is a separate project. Keep its current content, assets and host routing on the existing OEnd path until a dedicated corporate-site source/runtime decision is reviewed. Do not move corporate website hostnames into the OWeb Opoint workspace.

## Architecture source of truth

Use [the architecture index](docs/architecture/README.md) as the central navigation point. It assigns ownership to the product-boundary standard, OWeb extraction plan, Cloudflare platform map and OID identity policy. Do not maintain competing architecture copies in product READMEs.

## Production and compatibility

GitHub is the source of truth for code and review. Cloudflare is the runtime and data platform. Resend is the transactional email provider. Provider-specific financial integrations remain disabled until their contracts, credential custody, callback verification, reconciliation and operational requirements are approved.

Merging source code is not a production deployment. Production deployments and data migrations remain approval-gated. Never apply a remote database migration just because it exists in a repository.

## Public information

- Otya: https://otya.site
- Developer documentation: [OHub documentation](docs/ohub) (within OEnd, separate from OWeb)
- Organization profile: https://github.com/OtyaHQ/.github

Keep public documentation separate from internal operations. Do not publish secrets, private endpoints, internal infrastructure inventories, customer records, recovery material, signing keys or administrative procedures.

## Security and licensing

Report vulnerabilities privately through [SECURITY.md](SECURITY.md). This repository contains proprietary Otya backend software and infrastructure; use is governed by [LICENSE](LICENSE).

---

**OEnd · Otya backend**
