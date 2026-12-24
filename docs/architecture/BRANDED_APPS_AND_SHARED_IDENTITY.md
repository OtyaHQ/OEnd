# Branded Otya apps and one shared identity

> **Current naming notice (2026-12-25):** The app names and branding examples below predate the two-product Otya/Atlas decision. Use the [ecosystem naming standard](ECOSYSTEM_NAMING_STANDARD.md) for current names; the shared OID authorization and separation rules remain applicable. Retired media and implementation names are compatibility only.

**Status:** Architecture standard proposed for implementation review  
**Identity authority:** OID (Otya ID)  
**API gateway:** OEnd  
**Applies to:** Omy / Omy Play, Opoint, Otya Space, O and future first-party Otya apps  
**Scope:** OPoint and OWeb are internal, single-company software for Otya; Omy Play remains public. See [product boundaries](PRODUCT_BOUNDARIES_AND_PYTHON_STANDARD.md).

## 1. The central decision

Each Otya app may have its own product name, logo, colour palette, typography, navigation, onboarding and product profile. The person using those apps has one Otya identity.

OID remains the only authority for the person's account credentials, verified email, approved sign-in methods, account recovery, MFA, session lifecycle and account linking. First-party products must not create separate password stores or duplicate person accounts.

The rule is **one person identity, multiple branded product experiences, separate product permissions**.

An Otya ID sign-in does not automatically grant access to every product, company, subscription, device, owner console or administrator function. Each product remains responsible for its own entitlement and authorization checks.

## 2. What users should see

A person should not have to learn a different identity system for every Otya app.

Each app presents its own sign-in and sign-up entry point in its own brand:

- Omy / Omy Play shows Omy branding and offers **Continue with Otya ID**.
- Opoint shows Opoint branding and offers **Continue with Otya ID**. The page explains that a valid Otya account is not the same as being an authorized member of Otya's company.
- Otya Space shows the central account/security experience and linked apps.
- O presents its owner-only sign-in and step-up ceremony. It must not look like an ordinary consumer app login or turn an ordinary Otya account into an owner account.
- New first-party apps follow the same pattern.

A product may show a short branded welcome screen before authentication. The trusted identity step must make clear which application is requesting sign-in and that the credential is managed by Otya ID. The OID/identity screen can display the approved app name, logo and theme while retaining Otya ID security and trust wording.

Brand differences are presentation. They must not change the identity authority, required verification, token validation, MFA requirements or security policy.

## 3. First-time registration and returning sign-in

### First-time user

1. The user opens an Otya product and chooses **Create account** or **Continue with Otya ID**.
2. The app starts the approved OID authorization/sign-in flow using its registered application identity. The product cannot invent its own trusted display name, logo or callback destination.
3. OID offers the supported registration methods and verifies the required email or identity proof.
4. OID creates one account with one private immutable user UUID and one public Otya ID. The new public ID format is `3id#####`; existing `2IS########` IDs remain transitional login aliases and are not silently rewritten.
5. OID returns the authenticated identity to the requesting app through a short-lived, single-use authorization result.
6. The product creates or completes only its own profile and onboarding data. It does not create a second person account or password.
7. The product checks its own access rules before showing protected features.

If the email or Google identity already belongs to an OID account, registration must resolve to that existing account after proof of control. It must not create a second user because the user started registration from a different app.

### Returning user

1. The user opens the product and sees its own branded entry screen.
2. The product starts the OID sign-in flow. If the user already has a valid OID browser session, OID can reuse it after checking the active session; otherwise the user signs in.
3. OID authenticates the person and returns a result to the exact registered app callback.
4. The product establishes its own app session and loads its own profile, settings and permissions.
5. The product authorizes every protected operation against its own service-side data.

Where the user has an existing authenticated OID session, the flow can be low-friction. It must not silently bypass required MFA, consent, session revocation or product-specific authorization.

## 4. Account identifiers and profile separation

OID stores the private immutable `users.id` UUID as the relational identity key. The public Otya ID is an account identifier, not a password, recovery secret, MFA factor, company role or proof of business authority.

Email addresses, public Otya IDs, Google subject IDs and approved future login aliases resolve to the same OID account. Linking a new provider requires proof of control of both identities. Never merge accounts on matching display names, artist names or business names.

Product profiles remain separate from account credentials:

- Omy display name, avatar, creator/artist/channel name and media preferences belong to Omy's profile.
- Opoint company name, branch, staff role, employee number and business permissions belong to OPoint's company and membership records.
- Otya Space holds account settings, linked methods, sessions, security and consent management.
- O-specific owner authority, trusted-device grants and step-up state remain separate privileged records.

Keep the person UUID, company ID, membership ID and branch ID distinct. Do not use a shared staff login for a company.

## 5. Authentication protocol and browser/native sessions

The target standard for first-party cross-app sign-in is Authorization Code with PKCE S256 through OID, using exact registered callback URIs, transaction-specific state, issuer validation and resource/audience-bound tokens. Use the OIDC identity layer where the application needs a standard identity assertion; use OAuth scopes for delegated API access. Do not treat an OAuth access token as an identity token.

For each application:

- Register an immutable application/client ID, product name, verified brand assets, allowed app types, environment, exact redirect/callback URIs and permitted authentication methods.
- Development and production client registrations and credentials remain separate.
- Use PKCE S256 for browser public clients and native apps. A public mobile app must not contain a client secret.
- Use transaction-bound state and nonce where applicable, validate issuer and audience, and reject redirect mismatches, replayed codes and expired transactions.
- Return a one-time, short-lived authorization code. Exchange it through the app's trusted backend/BFF where applicable; native applications use the supported public-client exchange.
- Keep access tokens short-lived and refresh tokens rotated and revocable. Store native credentials in platform secure storage.
- Browser products establish a host-only Secure, HttpOnly, SameSite cookie through their own same-origin BFF. Never rely on a parent-domain `.otya.site` cookie shared across product subdomains, and never place long-lived tokens in localStorage or IndexedDB.
- Logout clears the local product session and revokes or ends its linked OID session as defined by the account-session contract. Account security must also provide session review and remote revocation.

The current OEnd browser account-session proxy already uses host-only cookies for its own origin. Preserve that boundary. A future first-party SSO flow must not broaden cookie scope to `.otya.site` to imitate single sign-on.

## 6. App branding registry

The identity experience must resolve brand information from an owner-reviewed OID application registry. The client must not be allowed to set trusted identity-page branding by posting arbitrary names, logos, colours or support URLs.

Each registry entry should contain:

- Immutable `client_id` and stable product key.
- Approved display name, logo/icon asset, theme tokens and short product description.
- Verified website origin, privacy policy, support destination and owner/contact record.
- Exact redirect URIs for each environment and allowed public-client types.
- Approved sign-in methods, token audience/resource and requested scope ceiling.
- Registration status, environment, review history, creation/update times and revocation state.

Only verified Otya-owned product domains and assets may be marked first-party. Brand changes should be reviewed and audited. A disabled or revoked client must not start new sign-in transactions, and outstanding sessions/grants must be revocable.

The registry describes the app requesting authentication; it does not give that app permission to read another product's data.

## 7. Product authorization after sign-in

| Product | What OID establishes | What the product must still verify |
|---|---|---|
| Omy / Omy Play | Person identity and active OID session | Connected-service entitlements, account/device ownership and feature eligibility. Local playback and local media features remain usable without an account where the product already supports this. |
| Opoint | Person identity and active OID session | Invitation acceptance, active company membership, company/branch scope, role, permissions and any required business verification. |
| Otya Space | Person identity and account security state | Authorization for account settings, linked methods, sessions and consent actions. |
| O | Person identity | Separate owner role, trusted-device grant, step-up verification and approval policy for privileged operations. |
| Otya Cloud Connector / public MCP | Person identity plus a registered external client | Per-client registration, consent, resource-bound token, per-tool scopes, quota, audit and the owning product's authorization. |

A user may be signed in successfully and still receive a product-specific “access not granted”, “invitation required” or “subscription required” result. This is correct behavior, not an authentication failure.

## 8. First-party apps, developer apps and internal services are different

Keep three trust categories separate.

**First-party Otya apps** use OID identity for the same Otya person account, with trusted first-party client registrations and product-owned permissions.

**Third-party developer apps** use the public developer app registry and explicit user consent. Their OAuth grants, redirect URIs, scopes, quotas and audit records are separate from first-party app login. A developer's MCP authorization is resource-bound to the Otya Cloud Connector; it is not a generic OID login token.

**Internal service-to-service integrations** use private Cloudflare Service Bindings and dedicated machine credentials or workload identity. A backend service token authenticates a service, not the human using the product. Internal MCP tools must remain invisible to the public MCP registry.

Never accept a normal OID account JWT as a substitute for an internal service credential, an owner grant or a resource-specific developer token.

## 9. Single-company OPoint and OWeb scope

OPoint and OWeb serve Otya's own company. OID is the shared person identity authority; OPoint remains authoritative for staff membership, branch and role permissions. Ordinary staff sign-in must never prompt for tenant creation, company setup, ownership or separate application enrollment.

Existing company, staff, branch and financial records must be preserved. Any one-time empty-installation founder provisioning or verified ownership handover is a separately authorized administrative operation, not a routine sign-in step. Customer-owned installations and multi-company self-service onboarding are out of scope.

## 10. Shared engineering standards across the ecosystem

To make the ecosystem feel coherent without combining product databases or runtimes:

1. **Identity contract:** one OID account model, session lifecycle, verification, account linking and recovery policy.
2. **App registry:** reviewed first-party client IDs, brand assets, callback URIs and environment separation.
3. **Brand system:** each product owns its identity, but shared accessibility, typography scales, spacing rules, error states, account entry patterns and “secured by Otya ID” treatment are documented as reusable design tokens/components.
4. **API contract:** one OEnd public API origin and versioned route catalogue, with product-owned endpoints and private service bindings.
5. **Typed clients:** publish generated or maintained Flutter/Dart and TypeScript clients from the OpenAPI contract; keep SDKs as convenience layers rather than authorization boundaries.
6. **Request observability:** propagate request IDs, use consistent error codes and measure latency, failure rates and authentication outcomes without logging tokens, passwords, OTPs or private payloads.
7. **Release discipline:** independent product CI, dependency/security checks, migration review, staged environments, feature flags, rollback and post-deploy verification.
8. **Data ownership:** central governance and reusable interfaces; no shared cross-product database or unrestricted cross-service data pool.

## 11. Migration and acceptance sequence

1. Inventory each existing app's sign-in, registration, refresh, logout and account-linking routes. Identify duplicate credential stores and legacy client flows without deleting or migrating user data.
2. Finalize the first-party OID application registry and the generic Authorization Code + PKCE / OIDC contracts. The MCP-specific OAuth flow is not a substitute for this work.
3. Implement and test a development-only OID authorization flow and app-branded identity screen. Keep production feature flags off.
4. Integrate one browser app through its same-origin BFF and one native app through PKCE. Confirm both resolve to the same immutable OID user UUID.
5. Migrate remaining first-party apps in controlled, backward-compatible releases. Keep product profiles, permissions and company records separate from public Omy Play.
6. Publish reusable design tokens, SDKs and API contracts after the actual implementation and tests support them.

Acceptance tests must prove: one person can sign into multiple Otya apps without duplicate accounts; unverified or unlinked identities cannot be silently merged; exact callback matching and PKCE are mandatory; code replay and revoked sessions fail; a browser session cookie is not sent to another subdomain; Opoint membership is required for company access; Omy entitlement checks remain product-owned; O login cannot be obtained from ordinary account sign-in; and public developer clients cannot discover internal tools.

## 12. Implementation status: not yet a completed SSO rollout

This document defines the target architecture. It does not claim generic first-party SSO is already implemented.

The existing OID service owns account identity/security, and OEnd has a same-origin browser account-session proxy. The separate draft Otya Cloud Connector work contains a development-gated MCP-specific OAuth/PKCE flow for the MCP resource and a limited scope. That is not yet a general-purpose first-party OIDC service for Omy, Opoint, Otya Space and O.

Production rollout still requires a separately reviewed OID client registry, general first-party authorization contract, consent/brand registry policy, integration tests, migration plan and explicit release approval.