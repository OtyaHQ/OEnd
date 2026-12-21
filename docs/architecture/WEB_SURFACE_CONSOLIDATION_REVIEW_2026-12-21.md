# Web surface consolidation review

**Evidence date:** 2026-12-21. **Status:** recommendation for owner review, not a migration approval. The company-only scope in [product boundaries](PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md) remains authoritative.

## Verified current state

Cloudflare Workers custom-domain and route inventory was checked read-only on 21 December. Apex, www, Space, Docs, Status and API custom domains target OEnd; the existing router canonicalizes Docs/Status to public apex paths. A direct Omy Play API route remains. OID, O, Omy, Opoint, OBackup and OEnd are deployed, as are isolated OID/Opoint staging services. There is no deployed OWeb or OWeb staging Worker or Opoint custom domain in this inventory. These facts describe configuration, not successful user journeys.

| Source surface | Current role and implementation | Remaining gap |
|---|---|---|
| OEnd `src/app` | Corporate site, public Omy/physical-shop information, Space/account and informational docs | Public navigation and sign-in handoffs require mobile/device and URL regression tests. |
| OEnd `src/components/WorkspaceDirectory.tsx` | Entitlement-aware directory in Space; OWeb correctly labelled unpublished | Launch the canonical company browser client only when the hostname, authenticated journey and release are verified. Never show private access merely because an OID account exists. |
| OEnd `apps/oweb` | Static browser UI and Worker BFF; email OTP/MFA, cookie session, read-only branch/catalog/staff/assignment views | No live deployment; staging with synthetic identities and role/branch denial tests; compare its authentication and views to the existing dashboard. |
| OPoint `dashboard/app` | React/Next-compatible company browser UI; workforce, governance, people operations and finance control panels; password and two-factor login | No verified production entry in current Cloudflare inventory; exact workflow coverage, hosting and secure BFF parity still need acceptance. |
| OPoint `apps/client` | Flutter native app shell for Otya company access | Real device and complete connected workflows; keep native client. |
| OPoint API | Business authorization and records; one authoritative company/branch/role boundary | Test the existing API workflows with both clients; independent acceptance before enabling any financial-provider operation. |

## Recommended direction

One recognizable Otya web experience, not one mixed-trust browser origin:

1. Keep the existing public website at `otya.site` and account directory at `space.otya.site`. Reuse Otya brand assets, accessible component patterns, typography, footer/support links and error-state conventions across surfaces. Do not duplicate the corporate website.
2. Treat OWeb as the web channel of OPoint, not a second business product. Compare OWeb's OTP/session/read-only capability and the existing OPoint dashboard's richer workforce/governance/finance screens. Select one canonical browser codebase based on actual workflow and security parity; retain both source trees until regressions and rollback are verified.
3. Reserve a staff-only origin (candidate: `opoint.otya.site`) for the chosen browser workspace. OPoint API stays private, OID provides identity, and OPoint rechecks membership, branch, role and action authorization; browser launch is not authority. No shared-domain credentials or direct client database access.
4. Keep Omy Play's public entry and device-first media separate. Keep O owner controls private and OHub informational. Do not expand this work into tenant onboarding, customer-hosted distributions, new native desktop clients or additional public software.
5. Existing same-origin BFF and host-only session contracts remain non-negotiable. Consolidating design/source is different from combining privileged and public HTML on one origin. Preserve existing routes, role enforcement, rollback, and OPoint's single business system of record.

## Staged acceptance checklist

- Inventory the two staff web clients route by route: authentication, session refresh/logout, verified company access, MFA and recovery, branches/catalog, assignments, staff management, workforce, governance and existing financial-control views.
- Establish which current backend workflows are implemented, which are read-only, and which are disabled. No invented figures or frontend permission decisions. Preserve safe existing operational functionality; defer new features.
- Reuse the existing approved OPoint dashboard components and OWeb session contracts as appropriate. Confirm API/session compatibility and an unambiguous source/ownership decision before moving files. Avoid a second writer or identity implementation.
- Review runtime choice separately. No additional public Worker solely for a branding change. An independently secured staff origin can have a distinct BFF when justified; do not route public assets through private business data or widen session cookies.
- Deploy the selected candidate only to explicitly approved isolated staging, using the existing staging dependencies. Verify login/revocation, MFA, suspended/missing membership, branch restrictions, same-origin checks, unknown/error states, accessibility, mobile and desktop layouts, and no production data/credentials.
- Confirm real-user acceptance, private recovery/rollback, build provenance and security review; only then approve a production hostname switch and publish the authorized launch link in Space.
- Retire a duplicate browser package only after its needed behavior, references and recovery path are accounted for. Keep OPoint Android and existing public route compatibility.

This review changes no Cloudflare DNS, routes, worker deployments, credentials, databases, provider activation or production policy.
