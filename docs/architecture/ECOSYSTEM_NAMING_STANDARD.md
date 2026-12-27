# Otya ecosystem naming and branding standard

**Current naming decision: 25 December 2026.** This standard applies across product UX, support, documentation, source, releases, cloud dashboards and new app registrations. It follows the [one-brand architecture](OTYA_SINGLE_BRAND_AND_CONSOLIDATION.md). It describes naming and ownership, not proof of production release.

| Name | Role and placement | Existing implementation identity |
| --- | --- | --- |
| **Otya** | Public brand and customer app launcher/display name; use **Otya Client** when distinguishing the Android app from the information website | `apps/otya-client` in `OtyaHQ/OEnd`; new Android package target `com.otya.client` |
| **Otya website** | Official information, shop services, support and verified downloads; not the customer app or staff workspace | `otya.site`, existing OEnd website implementation |
| **Atlas** | Private staff and management workspace; use **Atlas Web** for its browser interface | `OtyaHQ/Atlas-Otya`; `apps/oweb` in OEnd; existing `opoint` Worker/API paths are compatibility identifiers |
| **OtyaHQ** | Developer organization and technical stewardship | GitHub organization `OtyaHQ` |
| **Otya ID** | Shared sign-in and account security, not another product | `OID`, Worker `oid` |
| **OEnd** | Internal shared API, integrations and gateway | `OtyaHQ/OEnd`, Worker `oend` |
| **O** | Privileged owner intelligence, not a public app | Worker `o` and internal owner client |
| **OBackup** | Internal recovery and backup service | Worker `obackup` |
| **Otya Communications** | Approved official sender capability | Internal OEnd/OID adapters |
| **OHub / Space** | Documentation / account recovery compatibility surfaces, not apps | Existing routes and sources |
| **Omy Play / OPoint / OWeb** | Legacy product or implementation terms; use only when explaining compatibility, support, or historical evidence | Preserve registered IDs, existing runtime bindings, API contracts and release history until a separately validated migration |

Use the approved master Otya icon and brand palette across Otya and Atlas, with distinct product titles. Do not create a third product identity or use an obsolete media logo on new customer screens. Use descriptive text such as "Otya customer app" and "Atlas staff workspace" where ambiguity matters. Legal/company names must come from verified legal records; do not infer incorporation from branding.

## Technical names and environments

Existing Worker, D1, R2, KV, route, OAuth and Android identities are compatibility contracts, not display labels. Do not rename or repurpose immutable identifiers solely to improve branding. A verified display-title update that preserves the resource ID and bindings is permitted. The four KV titles were updated in place on 25 December; the [live registry](platform-runtime-registry.json) records their current names. New resources should use lowercase kebab-case with product and actual environment (for example `otya-client-staging`, `otya-client-prod`, `atlas-staging`); these examples are naming candidates, not claims of provisioned resource IDs. Secret names use uppercase snake-case with product and environment. Keep environment selection explicit, use the owning service only, and never include secret values or customer identifiers in names. No new duplicate deployment is required.

## Firebase

Firebase supports Otya Client push delivery only. Prefer project display names `Otya Client — Staging` and `Otya Client — Production`; verify unique available project IDs before registration. The Otya app uses its own verified Android package and signing identity; legacy Otya Player, Omy Play and OPoint projects are not customer app projects. Store dedicated service-account credentials in Cloudflare Secrets Store with the exact environment-specific names in the [setup runbook](../operations/OTYA_CLIENT_FIREBASE_SETUP.md). Do not store credentials in Firebase client config, public source, an APK or a chat. Keep customer messaging disabled until verified.

## 27 December 2026 — verified display-name cleanup and migration targets

The Appwrite administrator display name is now **OtyaHQ**. The organization remains OtyaHQ and the existing Otya Client — Production and Otya Client — Staging projects remain unchanged. The legacy media Firebase project display name is now **Otya Retired Media** and its Android registration nickname is **Retired Media Android**. These labels identify an archived product, not another active app. Its package and project ID are unchanged. Atlas and Otya Firebase project labels were already correct. The Atlas Google OAuth public name still requires correction in Google Cloud; access to its branding page was denied.

Use the following target naming for a reviewed infrastructure cutover, not as an instruction to create replacement resources immediately.

| Legacy implementation identifier | Canonical target or disposition |
| --- | --- |
| `opoint` | `atlas` |
| `opoint-api-staging` | `atlas-api-staging` |
| `opoint-dashboard-staging` | `atlas-web-staging` |
| `opoint-quickteller-staging-ingress` | `atlas-quickteller-staging-ingress` (only if still required) |
| `opoint-prod-db` | `atlas-prod-db` |
| `opoint-staging-db` | `atlas-staging-db` |
| `otya-end-db` | `oend-prod-db` |
| `otya-id-db` | `oid-prod-db` |
| `otyapoint-backups` | `atlas-backups` |
| `otya-auth-db`, `otya-store-db` | Retain as recovery-only until independently verified safe to retire |
| `otya-player-releases` | Retire only after removing live binding dependencies and verifying retention/recovery |

The four existing KV titles remain canonical, and the O, OID, OEnd, OBackup, and OEnd/O AI queue identifiers remain unchanged. Do not rename an Android package or Firebase project ID as an ordinary branding operation. Before any Worker or data-store cutover, verify supported rename semantics, service/deployment references, backup jobs, signed client compatibility and rollback. Require exact-head CI and coordinated acceptance before enabling the new runtime names. Never delete or duplicate data as a cosmetic operation. Historical records may retain old identifiers for traceability; public-facing text, current documentation and new configuration must follow the canonical product naming.

## Review checklist

- Name the two application products consistently; distinguish the website and internal services.
- Use approved master art and accurate release status.
- Verify the actual source/deployment environment and package IDs, not just labels.
- Keep legacy identifiers functional until verified migration; do not silently rename existing resources.
- Enforce server-owned identity, staff scope, recovery, and no cross-product access.
- Review code, tests, staging, rollback and post-deployment evidence before production.
