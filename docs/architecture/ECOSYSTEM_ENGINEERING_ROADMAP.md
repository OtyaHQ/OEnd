# Otya ecosystem engineering improvement roadmap

**Status:** Prioritized architecture and delivery plan for review  
**Scope:** Otya-operated first-party ecosystem services and their shared platform contracts  
**Primary platform owners:** OID (identity), OEnd (API/gateway), O (owner operations)

## 1. Outcome

The Otya ecosystem should operate as a coordinated platform while each product remains independently branded and independently owned.

The desired result is:

- A person uses one Otya ID across first-party products.
- Every app keeps its own product identity, workflows, profile, data and permissions.
- Shared capabilities have one documented API contract and reusable SDKs.
- Product databases remain separate; services communicate through authenticated APIs and service bindings.
- O has a reliable owner operations view, with auditable controls and clear approval gates.
- MCP is an additional interface for approved capabilities, not a replacement for the API, domain services or administrative control plane.
- Releases are observable, testable, reversible and coordinated across dependent services.

## 2. Architectural invariants

These rules apply to all new work:

1. **One person identity:** OID owns credentials, verified login methods, recovery, MFA, account linking and session lifecycle.
2. **Product-owned authorization:** Omy, Opoint, O and other products decide access to their own features and data. A successful OID sign-in is not a product permission.
3. **Separate data ownership:** do not merge product databases into one cross-product database. Use versioned service APIs and explicit data contracts.
4. **One public API ingress:** ecosystem clients use the OEnd API origin and versioned route groups. Product services remain private behind service bindings where the architecture requires it.
5. **Separate trust classes:** first-party apps, third-party developer apps, internal service identities and O owner sessions are different principals.
6. **No embedded secrets:** mobile/web clients contain public identifiers only. Provider credentials and machine tokens remain server-side.
7. **MCP is a facade:** each MCP tool calls the same tested domain capability as the product API or owner operations interface. Do not build independent provider/business logic in the MCP transport.
8. **No hidden privilege escalation:** high-impact writes, financial actions, user administration, IAM changes and deployments require their own explicit authorization, idempotency, audit and approval controls.

## 3. Target platform map

| Platform layer | Canonical responsibility | Main improvement |
|---|---|---|
| OID | Person identity and account security | General first-party SSO, trusted app registry, account linking and session controls |
| OEnd | Public API gateway, website/API edge and cross-service orchestration | Complete API contracts, uniform request/error conventions, typed clients and service observability |
| O | Private owner operations and system oversight | One verified operational view, evidence-backed diagnostics and approval-gated actions |
| Opoint | Business and tenant operations | Strict company/branch/member authorization, data isolation and business API contracts |
| Omy / Omy Play | Media product and local-first playback | Product-specific entitlements and profile; preserve offline/local operation |
| OWeb | Browser workspace experience | Same-origin BFF/session boundary and standalone customer deployment mode |
| OHub | Developer-facing information and integration guidance | Publish only APIs, SDKs, scopes and MCP tools that are implemented and tested |
| OBackup | Backup and recovery orchestration | Restore verification, retention policy, cross-service recovery order and evidence |

This map is an ownership guide, not a claim that each future capability is already implemented.

## 4. Priority 0 — identity and access correctness

**Goal:** make it safe and predictable to use more than one Otya product.

Work:

- Inventory all first-party registration, sign-in, refresh, logout, recovery and account-linking flows.
- Complete the OID first-party client registry and generic Authorization Code + PKCE / OIDC contract; do not reuse MCP-specific OAuth tokens for app sign-in.
- Migrate one browser app through its same-origin BFF and one native app through PKCE before moving the remaining apps.
- Add branded sign-in entry screens that resolve approved logos, colours and app names from the trusted app registry.
- Keep host-only browser cookies, secure native token storage and session revocation.
- Enforce product entitlements, Opoint membership/branch roles and O owner step-up as separate checks.

Exit criteria:

- One person can authenticate into multiple first-party apps without duplicate accounts.
- Wrong callback, wrong audience, replayed code, expired session and revoked session are rejected.
- A shared identity does not grant access to another company's Opoint data or O owner privileges.
- Standalone customer deployments remain independent of Otya identity.

## 5. Priority 1 — consistent API and client engineering

**Goal:** remove inconsistent integration behavior between apps and backend services.

Work:

- Inventory implemented routes from OID, OEnd, Opoint and Omy source. Publish an OpenAPI document only for routes whose methods and request/response schemas are verified.
- Define shared response/error conventions for new versioned endpoints: stable error code, safe message, request ID and appropriate retryability.
- Publish a canonical API route registry showing owner, authentication class, scope, rate limit, data sensitivity and version status.
- Generate or maintain typed Flutter/Dart and TypeScript clients from the contract.
- Keep each product's domain API separate under its product prefix; do not expose direct database connections to clients or neighboring products.
- Add contract tests for successful responses, authentication failure, insufficient permission, invalid schemas, rate limits, unavailable upstreams and compatibility aliases.

Exit criteria:

- A client team can integrate from the OpenAPI specification and SDK without reading Worker implementation details.
- API route changes fail CI if their contract and tests are not updated.
- Internal service bindings are not discoverable or callable from public clients.

## 6. Priority 1 — branded design system and user experience

**Goal:** independent product brands that still feel like one well-engineered ecosystem.

Work:

- Keep each product's name, logo, voice, imagery, colour palette and product navigation.
- Standardize shared foundations: typography scales, spacing, responsive breakpoints, accessibility, keyboard/focus states, form validation, loading/error/empty states and account/security patterns.
- Create shared components for sign-in entry, account menu, session alerts, notification preferences, support handoff and privacy disclosures.
- Give OID a trusted identity treatment ("secured by Otya ID") while rendering the requesting app's approved brand.
- Keep product-specific onboarding in the product; keep credentials and security settings in OID.
- Document brand asset rules, contrast thresholds, icon sizes and app-store/web metadata.

Exit criteria:

- Each app is recognizable without changing the shared identity or security rules.
- Shared UX components behave consistently on Android, mobile web and desktop.
- Brand assets shown during authentication come from an owner-controlled registry, never arbitrary caller input.

## 7. Priority 1 — reliability, observability and recovery

**Goal:** detect system problems early and recover without guessing.

Work:

- Standardize request IDs and propagate them across OWeb/BFF, OEnd, OID and product service calls.
- Record sanitized service metrics: outcome, latency, route, product owner, request ID and safe error code. Never log credentials, tokens, OTP values, private payloads or sensitive user records.
- Define health/readiness checks separately from public status. A health check must not leak infrastructure configuration.
- Define dependency maps and service-level targets for identity, API gateway, product APIs, notifications and backups.
- Make alerting actionable: service, affected capability, customer impact, first failing component, last successful deployment and runbook link.
- Maintain backup schedules and retention per data owner. Test restores, not only backup creation.
- Define recovery order for OID, OEnd, product databases and object storage; ensure the identity and API dependencies are restored before dependent applications resume.

Exit criteria:

- An owner can distinguish a product outage from an identity, gateway or provider outage.
- Each critical service has a tested restore runbook and recorded last restore test.
- Logs are correlated without storing secrets or raw private user content.

## 8. Priority 2 — internal operations and Otya Cloud Connector

**Goal:** make operations more useful without giving an agent unrestricted administrator power.

Work:

- Keep private O internal tools separate from the public developer MCP catalogue.
- Add provider adapters only for named, fixed-purpose operations with separate read-only credentials and tested response projections.
- Start with system inventory and diagnostics: Firebase Remote Config metadata, Google Cloud project summary, Cloudflare Worker inventory, GitHub repository and CI summaries.
- Add product-aware diagnostics through owning service APIs rather than direct D1 queries across product boundaries.
- Create a capability registry recording owner, data classification, risk, principal type, required scopes, rate limit, audit event, approval requirement and rollback strategy for each tool.
- Give tools stable names and versioned schemas. Keep arguments narrow and reject arbitrary URLs, SQL, shell commands, repository names, account IDs or resource paths unless an explicit fixed allowlist is part of the tool.
- Reuse a capability across product UI, REST API, SDK and MCP only when the authorization and error semantics are the same.
- Add write operations only as separate tools with distinct permissions, confirmation/approval and post-action verification. Never turn a read-only credential into a write credential.

Exit criteria:

- Public MCP exposes only user-authorized published developer capabilities.
- Internal O MCP remains behind the owner session plus backend service identity.
- Provider credentials are distinct from deployment tokens and cannot be listed or returned by tools.
- Every tool has positive and negative authorization tests and an audit trail.

## 9. Priority 2 — release and change management

**Goal:** prevent one app or backend change from unexpectedly destabilizing the whole ecosystem.

Work:

- Maintain a dependency/release graph: OID and OEnd changes may affect every first-party product; product-local changes should not require unrelated app releases.
- Use development, staging and production boundaries for app clients, data stores, provider credentials and MCP flags.
- Require CI gates for tests, type checks, config validation, lint, build, security/secret scans and contract tests.
- Review database migrations independently: inspect current schema, migration ordering, backup/restore, compatibility with old app versions and rollback limitations.
- Require explicit release authorization, a dry run, canary/percentage rollout where supported, smoke tests and post-release verification.
- Keep production feature flags disabled until their dependency, identity, authorization and rollback tests pass.
- Maintain a release ledger with commit, changed services, migration IDs, feature flags, approver, verification evidence and rollback instructions.

Exit criteria:

- A draft PR is never described as deployed.
- A green unit test is not described as a verified production integration.
- Each production rollout has a recorded plan, owner, verification and rollback path.

## 10. Immediate sequence

1. **Reconcile current OEnd draft branches.** The public MCP/stateless private operations branch and the separate MCP OAuth/PKCE foundation are not yet one integrated release. Review protocol compatibility, authentication boundaries and tests before deciding their merge order.
2. **Review and agree the shared identity standard.** Confirm app brand registry, generic first-party OID authorization flow and product authorization boundaries before implementing cross-app login.
3. **Finish the internal MCP read-only validation.** Confirm the Firebase and GCP adapters plus the separate Cloudflare and GitHub readers pass tests. Configure no production credentials as part of this review.
4. **Inventory the current app login/API/UX surfaces.** Create a source-backed matrix per app: current method, OID involvement, session type, product entitlement checks, API routes, local/offline mode, owner and test coverage.
5. **Publish the API contract and common SDK plan** from verified source, then complete shared request IDs/error handling/contract tests.
6. **Run reliability and recovery checks** before expanding write-capable automation.
7. **Expand O capabilities and MCP by demand**, always through explicit domain capabilities with risk and permission reviews.

## 11. What this roadmap does not authorize

This roadmap is not authorization to merge the draft PRs, change OID production login behavior, migrate or combine user data, alter Cloudflare/GCP/Firebase IAM, create/upload credentials, change DNS/routes, deploy Workers, enable production feature flags, expose private databases, or add financial/user-administration write tools.

Those changes each require their own source review, test evidence, explicit release approval and rollback plan.