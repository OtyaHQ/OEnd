# Otya identity, product profiles and official channels

**Status:** approved architecture direction; implementation remains subject to the release gates below.

## One person, one Otya account

OID is the single identity authority for a person across Otya products. Each person has one private immutable `users.id` UUID and one public Otya account identifier. Product applications must not create a second credential store or a second person account for the same individual.

New public Otya IDs use the format `3id` plus exactly five decimal digits, for example `3id35189`. The ID is public and is not a password, recovery factor, or proof of company authority. The five-digit namespace has 100,000 possible values; the allocator must enforce uniqueness and fail closed when capacity is exhausted. Plan a versioned expansion before approaching exhaustion.

Existing `2IS########` IDs remain accepted as legacy aliases while existing accounts are preserved. Do not rewrite existing public IDs, issue a second identity, or run a bulk account migration without a separately reviewed collision report, backup, rollback plan, and explicit approval.

The private UUID remains the relational primary key. Email addresses, public Otya IDs, Google subject IDs and any future verified login aliases resolve to that same account. Account linking must prove control of both identities; never merge accounts on matching display names alone.

## Branded app sign-in standard

Every Otya first-party product may retain its own name, logo, colours and onboarding, but the person account and account-security authority are shared through OID. A person registers once; product profile data and product permissions remain owned by their respective services.

The target flow, app-brand registry, OID Authorization Code + PKCE requirements, browser/native session rules and staged rollout are defined in [Branded apps and shared identity](BRANDED_APPS_AND_SHARED_IDENTITY.md). This is the canonical cross-product sign-in standard. It does not imply generic first-party SSO is already deployed: the existing OID account APIs and OEnd browser session proxy are present, but the general OID first-party client/authorization flow remains a separately gated implementation task. The MCP-specific OAuth implementation must not be reused as a generic app login token.

## Product-specific sign-in and authorization

| Product | Sign-in experience | Authority after authentication |
|---|---|---|
| Omy / Omy Play | Email + password or Google | OID session plus Omy product entitlements |
| Opoint workspace | Public Otya ID + password; legacy IDs remain transitional | OID authenticates the person; Opoint checks invitation, active company membership, branch scope, role and permissions |
| Otya Space | Account-security and linked sign-in methods for the same OID identity | OID account settings and security controls |

A Google-only account can establish a password through the verified-email account recovery/password-setup flow. This updates the existing OID account; it must not register a second account. Opoint staff access is granted only after a company invitation is accepted and an authorised Owner/Admin activates the membership. An Otya ID by itself never grants business access.

Telegram is for outbound notices, announcements, posts, updates and event notifications only. It is not a sign-in provider, OTP route, account-linking mechanism or account-recovery channel.

## Media-player names and business identities

Omy is the media-player product, not a separate identity system. A person's Omy profile uses their selected display name. Creator, artist, channel or public-facing names are profile attributes attached to the same OID account; they are not usernames that create another login or another person record. Public display names can differ from legal names, email addresses and Otya IDs.

A person may also hold one or more Opoint company memberships using that same OID account. A business is a tenant/entity, not an employee's OID account. Keep `company_id`, `membership_id`, `branch_id` and the person's private `users.id` distinct. Business name, public slug and employee role are business/profile data, not authentication secrets. Never use one employee's account as the shared login for an entire company.

Product-specific data remains owned by its product service. OID provides identity and verified claims; each product service authorises its own actions and stores its own domain records.

## Official Otya social channels

The official brand handle is **@otyahq** on each of these channels:

- TikTok: https://www.tiktok.com/@otyahq
- YouTube: https://www.youtube.com/@otyahq
- Instagram: https://www.instagram.com/otyahq/
- X: https://x.com/otyahq

Use the same canonical handle and Otya brand identity across official bios, website footer/header links, release announcements, and cross-channel notices. Keep channel-specific content formats and posting cadence appropriate to each platform. These links record the handle supplied by the Otya owner; confirm platform ownership and profile URLs before publishing them from a newly launched public website.

Social publishing must be an outbound integration, not an authentication dependency. Use provider-authorised OAuth/app credentials stored in Cloudflare secrets or another approved secret manager, with least privilege, per-channel revocation, audit logs, rate limits and an approval queue for automated posts. Never commit social access tokens to GitHub or expose them to browser clients. Where platform API access is unavailable or not approved, retain a manual publishing workflow.

## Security and operating requirements

- Keep OID as the single account source of truth and avoid product-local password tables.
- Use short-lived access tokens, rotating refresh tokens, session revocation, MFA where enabled, and account-level plus IP-level login throttling.
- Do not trust a submitted Otya ID, business name, display name, company ID or role without resolving it server-side.
- Keep browser sessions host-only, Secure, HttpOnly and SameSite; enforce CSRF and exact Origin checks.
- Use Android Keystore-backed secure storage for native token storage. Do not persist long-lived browser tokens in localStorage or IndexedDB.
- Keep product permissions and data boundaries separate even though identity is shared.
- Record identity linking, membership invitations, role changes, account recovery and administrative actions in append-only audit events.
- Do not change production DNS, secrets, identity data, databases or deploys as part of a documentation or source-only change.

## Rollout sequence

1. Update OID allocation and login validation for new `3id#####` IDs while preserving legacy `2IS########` login.
2. Align Opoint Android and browser clients with the new public ID format; retain the host-only browser-session BFF gate.
3. Verify Omy still uses email/password and Google on the same OID account and renders the media profile display name without creating a second account.
4. Add profile/alias management in Otya Space with verified ownership and safe rename rules.
5. Build the approved social-channel registry and optional queued publishing adapters.
6. Only after staging, collision, backup/restore, security, compatibility and account-recovery evidence passes should any production migration or deployment be proposed.
