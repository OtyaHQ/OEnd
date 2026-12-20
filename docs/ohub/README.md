# OHub

**OHub** is the public developer and partner documentation repository for the Otya ecosystem. It is maintained separately at [`OtyaHQ/OHub`](https://github.com/OtyaHQ/OHub). **OWeb** is the separate Opoint browser-workspace source repository at [`OtyaHQ/OWeb`](https://github.com/OtyaHQ/OWeb). OWeb supports the existing Otya ecosystem profile and a future customer-owned standalone profile; it is not the public Otya corporate website. OHub publishes public documentation, safe examples, product guidance and integration information—not product application code, private operations or administrative controls.

> Otya master branding follows the owner-approved original artwork. See [the Otya brand identity standard](BRAND_IDENTITY.md). Do not use substitute or redrawn logos.

## Public surface

- Official ecosystem domain: https://otya.site
- Official social channels: [TikTok](https://www.tiktok.com/@otyahq) · [YouTube](https://www.youtube.com/@otyahq) · [Instagram](https://www.instagram.com/otyahq/) · [X](https://x.com/otyahq)
- News and public product updates: [Otya News](news/)
- Security: [OHub security policy](SECURITY.md)
- Developer and partner guidance: this repository

Use only routes verified on the official domain. Do not publish guessed documentation, download, status or account URLs.

Official ecosystem email is sent under the **Otya** sender identity. Product-specific email, consent and notification rules are governed by the [Otya Standard](https://github.com/OtyaHQ/OEnd/blob/main/docs/architecture/COMMUNICATIONS_STANDARD.md). OHub documents only public-safe channel policies; it never exposes internal delivery logs, recipient data or provider credentials.

## Latest update

- [Otya 1.0 confirms its local-first Music scope — 2 September 2026](news/2026-09-02-local-first-music-scope.md)

## Operating documents

- [Otya brand identity standard](BRAND_IDENTITY.md)
- [Beta scope and acceptance](BETA.md)
- [AI operating model](AI_OPERATING_MODEL.md)
- [Product assistant boundaries](PRODUCT_ASSISTANTS.md)
- [AI provider strategy](AI_PROVIDER_STRATEGY.md)
- [Public automation policy](PUBLIC_AUTOMATION.md)
- [Developer and communication channels](DEVELOPER_CHANNELS.md)
- [Public Postman collection](postman/Otya-public.postman_collection.json)
- [Otya ecosystem service blueprint](platform/SERVICE_BLUEPRINT_AND_PRICING_V1.md)
- [Public ecosystem service map](ECOSYSTEM_SERVICE_MAP.md)
- [Otya ecosystem engineering standard](ENGINEERING_STANDARD.md)
- [Security and vulnerability reporting](SECURITY.md)


## GitHub organization profile and OHub

OHub remains the public developer and partner documentation repository. It is not the GitHub organization profile repository and should not be renamed or repurposed as one.

A separate public repository named [`.github`](https://github.com/OtyaHQ/.github) now hosts the OtyaHQ organization profile at `profile/README.md`. Public community-health templates and reusable workflows may be added there after review. This special repository complements OHub; it does not replace the public documentation hub.

Keep OHub focused on public product documentation, safe API examples, partner guidance and release information. OWeb is the separate Opoint browser-workspace source repository; the public corporate website remains on its existing OEnd asset route. OHub is the documentation hub, not the browser client. OWeb's static shell does not yet implement its authenticated BFF/session boundary.

## Canonical product names

- **Otya** — umbrella brand for the connected ecosystem.
- **OWeb** — separate Opoint browser-workspace source repository at [`OtyaHQ/OWeb`](https://github.com/OtyaHQ/OWeb). It targets the existing Otya ecosystem profile and a future isolated customer-owned profile. The current repository contains only an initial static workspace shell; live Opoint sessions and business workflows are not yet implemented.
- **Opoint** — business application for workforce, retail, inventory and agency operations. The existing Otya-operated deployment remains private; future standalone customer installations are isolated per company and are not a shared multi-customer SaaS.
- **Omy Play** — local-first media application.
- **Otya OS** — unified platform and shared experience.
- **O** — private owner-AI application.
- **OEnd** — shared backend, service integration and infrastructure; it hosts the OID identity service.
- **OID** — shared account identity, verified-email sign-in and authenticator security; Telegram is used for announcements, posts, product/release updates and events only.
- **OHub** — this public developer and partner documentation surface. OHub documentation is distinct from the OWeb Opoint browser workspace.

Product data and privileges remain isolated. OHub contains only intentionally public contracts, samples and guidance. It must never contain private operational inventories, credentials, signing material, personal data, customer financial data or owner-only AI tools.

## What belongs here

- Public product and developer-facing documentation.
- Public release and service-health checks with verified sources.
- Safe API examples containing no credentials or private user data.
- Links to official Otya support, security and community surfaces.
- Public GitHub Actions that operate only on information safe to expose.

## What does not belong here

Do not commit or print production credentials, API keys, signing material, tokens, service-account files, private source code, internal infrastructure inventories, private endpoints, administrative procedures, user data, crash payloads or account-recovery material.

As application and owner-source repositories transition to private, OHub remains the stable public developer hub and the separate `.github` repository hosts the public organisation profile. Public OHub and `.github` documentation workflows must operate only on public inputs unless a separately reviewed security design explicitly permits otherwise.

## Release status

A successful CI build is not the same as a released or physically device-tested build. Public release claims must link to immutable build evidence and verified product status.

## Security

Please use the [OHub Security Policy](SECURITY.md) to report vulnerabilities privately. Do not publish secrets, tokens, exploit details or user data in a public issue.
