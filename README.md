# Otya End

**OEnd** is the shared backend platform and integration layer for **Otya OS** and its connected products. It is not the public website and should not own marketing pages, product landing pages or the general website UI.

**OWeb owns the public website and web application experience.** OWeb renders pages and user interfaces. Its server-side application layer talks to OEnd through a private service binding. A browser talks to OWeb through same-origin routes; it does not call private product Workers, databases or providers.

OEnd owns the public API gateway at `api.otya.site`, identity/product integrations, shared server-side capabilities, webhooks, notifications and internal service contracts.

**Otya Communications** is the shared user-visible sender identity for official ecosystem email and approved notifications. OID/OEnd centralize provider credentials, templates, consent and delivery orchestration; product services remain responsible for their event meaning and recipient authorization. The canonical rules are in [Otya Communications Standard](docs/architecture/COMMUNICATIONS_STANDARD.md).

## Product boundaries

- **Otya OS** — the unified platform and shared experience.
- **OWeb** — public Otya website and web application frontend, including page rendering, navigation, product experiences and browser-facing backend-for-frontend routes.
- **Otya End** — backend-only API gateway, shared business/application services, integrations, notifications and service orchestration.
- **OID** — shared person identity, account security and sessions.
- **Opoint** — private retail, workforce, inventory and agency operations for Otya.
- **Omy Play** — local-first music and video. Core playback remains useful without the backend; account and connected capabilities use the shared Otya identity.
- **O** — private owner-facing AI coordinator and intelligence workspace. Privileged execution stays server-side and approval-gated.
- **OBackup** — isolated backup and recovery operations.
- **OHub** — public developer and partner documentation. OHub is not the Otya website frontend.

Legacy repository slugs, API paths and resource identifiers may remain where required for compatibility. Do not rename or delete a deployed resource solely to make its name match the product label.

## Client access contract

- Web browsers call only same-origin OWeb routes such as `/api/*`. OWeb's server-side BFF calls OEnd privately through a Cloudflare Service Binding.
- Native clients call one public API hostname: `https://api.otya.site/v1/*`.
- OEnd routes requests to private OID and product services through explicit service bindings.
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

OWeb should render public pages from validated content and configuration supplied by OEnd, not hard-code business content into deployments. The content model should cover navigation, page sections, product cards, public announcements, FAQs, download/release metadata, SEO fields, footer links, supported locales and feature availability.

Content changes should be publishable without a website code deployment. Use a draft/review/publish workflow, version history, scheduled publishing where needed, an audit record and cache invalidation. Keep media files in private or appropriately public R2 paths with validated delivery URLs; keep editable structured metadata in the existing owning data service. Do not create another database merely for the website.

The public site should support English and Luganda content with complete loading, empty, not-found, offline/unavailable and error states. Feature flags must be server-controlled and environment-scoped. Do not make a remote config value capable of enabling privileged operations or financial execution.

## Architecture source of truth

Use [the architecture index](docs/architecture/README.md) as the central navigation point. It assigns ownership to the product-boundary standard, OWeb extraction plan, Cloudflare platform map and OID identity policy. Do not maintain competing architecture copies in product READMEs.

## Production and compatibility

GitHub is the source of truth for code and review. Cloudflare is the runtime and data platform. Resend is the transactional email provider. Provider-specific financial integrations remain disabled until their contracts, credential custody, callback verification, reconciliation and operational requirements are approved.

Merging source code is not a production deployment. Production deployments and data migrations remain approval-gated. Never apply a remote database migration just because it exists in a repository.

## Public information

- Otya: https://otya.site
- Developer documentation: https://github.com/OtyaHQ/OWeb (OHub content)
- Organization profile: https://github.com/OtyaHQ/.github

Keep public documentation separate from internal operations. Do not publish secrets, private endpoints, internal infrastructure inventories, customer records, recovery material, signing keys or administrative procedures.

## Security and licensing

Report vulnerabilities privately through [SECURITY.md](SECURITY.md). This repository contains proprietary Otya backend software and infrastructure; use is governed by [LICENSE](LICENSE).

---

**OEnd · Otya OS backend**
