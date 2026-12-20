# Otya End

**OEnd** is the shared backend platform and integration layer for **Otya OS** and its connected products. It is not the public website and should not own marketing pages, product landing pages or the general website UI.

**OWeb is the customer-installed Opoint browser workspace.** It is the website people use to access their own Opoint business installation from computers and other browser-enabled devices. It uses that installation's Opoint API and same-origin session/BFF; it does not connect directly to the business database. For the existing Otya ecosystem profile, the OWeb BFF may call OEnd through a private service binding. For a standalone customer installation, the BFF calls that customer's Opoint API without requiring OEnd or Otya ID. The public corporate website at otya.site is a separate surface and remains on its current OEnd asset path until a different corporate-site project is approved.

OEnd owns the public API gateway at `api.otya.site`, identity/product integrations, shared server-side capabilities, webhooks, notifications and internal service contracts.

**Otya Communications** is the shared user-visible sender identity for official ecosystem email and approved notifications. OID/OEnd centralize provider credentials, templates, consent and delivery orchestration; product services remain responsible for their event meaning and recipient authorization. The canonical rules are in [Otya Communications Standard](docs/architecture/COMMUNICATIONS_STANDARD.md).

## Source consolidation candidate

The source snapshots of O, OWeb and OHub and their independent validation workflows now reside in [`apps/o`](apps/o), [`apps/oweb`](apps/oweb) and [`docs/ohub`](docs/ohub) respectively. This source consolidation does not change runtime ownership, deployed endpoints, data boundaries or active release channels. See the [four-repository migration and cutover gates](docs/architecture/REPOSITORY_CONSOLIDATION.md).

## Product boundaries

- **Otya OS** — the unified platform and shared experience.
- **OWeb** — independently installable authenticated browser workspace for Opoint users on computers; it uses the matching Opoint API and the customer's own session boundary.
- **Otya End** — backend-only API gateway, shared business/application services, integrations, notifications and service orchestration.
- **OID** — shared person identity, account security and sessions.
- **Opoint** — private retail, workforce, inventory and agency operations for Otya.
- **Omy Play** — local-first music and video. Core playback remains useful without the backend; account and connected capabilities use the shared Otya identity.
- **O** — private owner-facing AI coordinator and intelligence workspace. Privileged execution stays server-side and approval-gated.
- **OBackup** — isolated backup and recovery operations.
- **OHub** — public developer and partner documentation. The corporate Otya website is separate from OWeb and remains served by the current OEnd asset path until its own source/runtime decision.

Legacy repository slugs, API paths and resource identifiers may remain where required for compatibility. Do not rename or delete a deployed resource solely to make its name match the product label.

## Client access contract

- Opoint browser users call same-origin OWeb routes. In the Otya ecosystem profile, OWeb's BFF can call OEnd privately through a Cloudflare Service Binding; in a standalone customer profile, the BFF calls that customer's Opoint API directly within the customer's environment.
- Native Otya ecosystem apps use `https://api.otya.site/v1/*`; standalone customers configure the API endpoint belonging to their own Opoint installation.
- OEnd routes requests to private OID and product services only for the Otya ecosystem profile. Standalone Opoint does not require OEnd or Otya ID.
- Product Workers, databases, object storage, email services and payment providers are never called directly from browser code.
- The public API uses one versioned contract and product route groups, rather than separate API hosts for every product.
- Existing paths remain as compatibility aliases until installed clients and request telemetry demonstrate that removal is safe.

## Engineering and safety principles

- One person identity, with product-specific authorization and data ownership.
- No browser-supplied roles, provider secrets, or trusted identity claims.
- No cross-product direct writes to another product's database.
- Financial operations must be idempotent, atomic where possible, auditable and reconciled.
- Unknown provider outcomes remain UNKNOWN until independently confirmed.
- Email and internal service routes require server-side secrets and bounded permissions.
- AI can prepare and recommend actions; privileged execution requires explicit authorization.
- Production migrations, deployments, DNS changes, secret rotation and payment-provider activation require reviewed change control, recovery and post-change verification.
- Preserve user data, local-first guarantees and existing compatibility contracts.

## Dynamic website and application content

OWeb renders the Opoint browser workspace, not the public corporate website. It displays company, branch, staff and operational information returned by the customer's Opoint API after server-side authorization. The customer-owned deployment controls the website host, domain, session/BFF and API endpoint. Do not put company business rules, financial calculations or persistent data access into browser JavaScript.

The public Otya corporate site is a separate project. Keep its current content, assets and host routing on the existing OEnd path until a dedicated corporate-site source/runtime decision is reviewed. Do not move corporate website hostnames or Omy public pages into the OWeb Opoint workspace.

## Architecture source of truth

Use [the architecture index](docs/architecture/README.md) as the central navigation point. It assigns ownership to the product-boundary standard, OWeb extraction plan, Cloudflare platform map and OID identity policy. Do not maintain competing architecture copies in product READMEs.

## Production and compatibility

GitHub is the source of truth for code and review. Cloudflare is the runtime and data platform. Resend is the transactional email provider. Provider-specific financial integrations remain disabled until their contracts, credential custody, callback verification, reconciliation and operational requirements are approved.

Merging source code is not a production deployment. Production deployments and data migrations remain approval-gated. Never apply a remote database migration just because it exists in a repository.

## Public information

- Otya: https://otya.site
- Developer documentation: OHub repository (separate from the OWeb Opoint browser workspace)
- Organization profile: https://github.com/OtyaHQ/.github

Keep public documentation separate from internal operations. Do not publish secrets, private endpoints, internal infrastructure inventories, customer records, recovery material, signing keys or administrative procedures.

## Security and licensing

Report vulnerabilities privately through [SECURITY.md](SECURITY.md). This repository contains proprietary Otya backend software and infrastructure; use is governed by [LICENSE](LICENSE).

---

**OEnd · Otya OS backend**
