# Otya Cloud Connector — product integration roadmap

**Status:** product-owner and authorization gates for future integrations  
**Current feature flags:** OEnd and OID remain disabled  
**Current candidate capability:** read-only OID identity status, scope `status:read`  
**Review date:** 2026-12-15

## Admission rule

A product is added only after its owning service publishes a versioned API that performs authorization itself. OEnd calls that API through an existing private service binding; it must not query product databases, object stores or provider APIs directly.

Every tool requires an owner, use case, risk/data classification, closed input/output schema, scope mapping, rate/timeout budget, audit event, retention rule, tenant-isolation and negative authorization tests, plus a rollback/disable plan. Product and security owners must approve the tool before it enters OEnd's fixed allow-list.

A Worker binding alone is not authorization evidence. No generic `execute`, `query`, `admin`, arbitrary URL, SQL or shell tool is permitted.

## OID and OEnd — current foundation

OID owns developer registration, user consent, OAuth tokens, refresh rotation, revocation and MCP token verification. OEnd owns the Streamable HTTP transport, resource metadata, tool discovery, rate limits and minimized public audit events. Otya Space provides the consent and development-client interfaces.

Source now includes a disabled development OAuth foundation, one read-only OID identity-status tool and a same-origin consent/developer-management interface. The OEnd BFF passes active refresh-session proof only from HttpOnly cookies over the private service binding. Ordinary account JWTs are not MCP access tokens.

**Gate before a development connection:** typecheck and all test suites pass; additive migrations are applied only to isolated development D1; a real MCP client completes discovery, PKCE S256, consent and a status call; wrong-resource, expired, replayed, revoked and insufficient-scope tokens fail; logout invalidates app-management and consent; audit, quota and rollback behavior are verified. Keep both feature flags false until this evidence is recorded.

## Opoint — tenant-scoped reporting, not admitted

Potential future value is read-only reporting for an authenticated Opoint staff member, limited to that user's assigned company and branch.

The inspected Opoint AI boundary and Cloudflare API notes describe the business API as a migration/transition area. They require the new identity and membership model to be validated before business routes are used. A private Worker binding does not prove staff membership, company ownership or branch scope.

Before any Opoint tool:
- Opoint publishes and approves a stable versioned API contract.
- The API resolves OID user identity to active Opoint staff membership server-side.
- The API independently checks current role and company/branch membership on every request.
- Tests prove a user cannot access another company or branch, including via guessed IDs and stale/revoked membership.
- Returned fields are allow-listed and preferably aggregated; OEnd never reads Opoint D1, R2, Firebase, payment providers or secrets directly.

Not in scope: sales finalization, inventory mutation, payment/customer writes, ledger posting, refunds, role changes, or cross-tenant reporting.

References: [Opoint AI boundary](https://github.com/OtyaHQ/OPoint/blob/main/docs/AI_BOUNDARY.md), [Opoint production readiness](https://github.com/OtyaHQ/OPoint/blob/main/docs/production-readiness.md).

## Omy Play — public product metadata only

Potential future value is public release metadata, supported versions, download/catalog metadata and public help/configuration already served by a production API.

Omy Play is local-first. The connector must never enumerate or read device media, local paths, playback history, playlists, thumbnails, Private/Vault data, files or local metadata. Those remain on the user's device.

The inspected Omy documentation describes a backend companion/staging boundary, not a verified production account-data API. Do not add Omy tools until a production endpoint and data contract are documented and independently deployed.

Before any Omy tool: product owner approval, stable versioned endpoint, public/private field classification, proof that no device-local/private data is returned, cache/retention policy, rate limits and integration tests.

References: [Omy AI boundary](https://github.com/OtyaHQ/Omy/blob/main/docs/AI_BOUNDARY.md), [Omy current scope](https://github.com/OtyaHQ/Omy/blob/main/docs/OTYA_CURRENT_SCOPE.md).

## OHub — public developer documentation

Potential future value is public documentation search, API references, SDK examples, release notes and integration guides.

OHub is the natural documentation surface after the real OAuth flow, endpoint and tool catalogue have passed development verification. Documentation does not prove an endpoint exists.

Before publication, verify the canonical endpoint, OAuth/client setup, supported protocol version, tool catalogue, errors, privacy/security policy, support owner and deprecation process.

Reference: [OHub repository](https://github.com/OtyaHQ/OHub).

## Google Cloud and BigQuery — separate delegated integration

Potential future value is user-authorized access to specifically approved BigQuery datasets for an approved reporting use case. This is a separate third-party integration, not a reason to grant the connector project-owner access.

Before connection:
- Use a supported delegated authorization model or workload identity federation with a dedicated identity; never embed a long-lived service-account key in OEnd, OID, client apps, source control or browser storage.
- Grant only the minimum dataset/table read permissions.
- Enforce dataset/table and row/column policies at the data boundary.
- Use parameterized allow-listed query templates; no arbitrary SQL, project-wide enumeration, job administration or Google Cloud project administration.
- Apply query cost/bytes limits and log only safe query metadata.
- Prove revocation independently of the Otya account session.

Do not add BigQuery until the project, billing account, target datasets, IAM and development credentials are explicitly verified.

## Private owner and administrative surfaces

O, O Admin, Command Center, owner memory, internal support content, infrastructure management, Cloudflare/GitHub administration, deployments, environment secrets, direct databases, financial writes and destructive controls stay outside public MCP. Private owner workflows require their own authorization and approval path.

## Integration order

1. Complete OID/OEnd development OAuth and test with an external MCP client using status-only access.
2. Publish accurate setup documentation through OHub.
3. Admit only Omy public product metadata once its production API is verified.
4. Admit one Opoint tenant-scoped read-only report only after membership and cross-tenant tests pass.
5. Evaluate BigQuery as a separate delegated integration with dataset-level IAM.
6. Re-review each tool when scopes, data sources, endpoints or tenant policies change.

This is a dependency plan, not a claim that downstream integrations are implemented. Production remains disabled pending a separate release decision.
