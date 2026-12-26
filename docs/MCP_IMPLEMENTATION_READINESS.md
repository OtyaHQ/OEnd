# Otya Cloud Connector implementation readiness

**Connector name:** Otya Cloud Connector  
**MCP server identity:** `otya-cloud-connector`  
**Status (26 December 2026):** protocol and OAuth foundations are merged; the live public, private and OAuth MCP feature gates remain disabled pending independent authenticated acceptance.  
**Canonical service owner:** OEnd  
**Identity authority:** OID  
**Platform owner:** Otya OS  
**Public developer documentation:** Otya website `/docs` (historical OHub content consolidated)  
**Private owner assistant:** O  
**Review date:** 2026-12-15

## Decision

Build the Otya MCP server as a capability-limited interface inside OEnd. Do not create a second backend, a second identity provider, a separate public AI product, or a new Worker solely to host MCP.

Canonical current names are Otya, OEnd, Otya ID (runtime `oid`), O, Atlas (runtime `opoint`), OBackup and Otya Cloud Connector. Historical OHub and Omy Play names describe consolidated documentation and retired media, not additional live services. Otya Cloud Connector is the branded developer-facing MCP capability hosted by OEnd, not a separate backend.

## Repository evidence

The current OEnd developer-platform specification defines OTYA MCP as an optional AI/agent interface over explicitly published developer tools and scopes, separate from private Admin AI tools. It places MCP after app registration, OAuth/scopes, API contracts, audit logs, webhooks and SDK foundations in the rollout order.

The current OEnd runtime is `oend`, configured in `wrangler.toml`, with the API host routed to the OEnd Worker. Its live service bindings target `oid`, `o` and `opoint`; the disconnected legacy `omy` Worker was removed on 26 December 2026. Otya ID is the shared identity service.

The feature branch adds the Otya Cloud Connector, an OEnd-hosted stateless Streamable HTTP handler at the exact `https://api.otya.site/mcp` path, a read-only public OID identity-status tool, protocol and handler tests, a D1 audit-table migration, and the Phase A foundation. OEnd serves Protected Resource Metadata and proxies OID Authorization Server Metadata through a private service binding. OID now has a development-only OAuth foundation: owner-scoped app registration, pinned CIMD metadata, PKCE authorization codes, consent transactions, hashed resource-bound tokens, refresh rotation/replay revocation, user grant revocation and a private verifier. Otya Space now includes the consent page, same-origin consent BFF and developer-connection management page. Both public feature flags remain false. The operational runbook records the live additive audit/OAuth tables and disabled flags; external-client connection still requires isolated development and independent authenticated acceptance.

## Existing security boundaries to preserve

- OID remains the identity authority; MCP must not invent a parallel account system.
- OID's ordinary account access JWT must not automatically be accepted as an MCP token. MCP needs a token whose issuer, audience/resource, expiry, client identity and granted scopes are validated for the MCP resource.
- Public Developer Apps and their OAuth grants remain separate from O Admin/Command Center authorization.
- O remains owner-only. No private owner tools, support inbox, Cloudflare/GitHub administrative actions, infrastructure secrets or owner memory may appear in the public MCP tool catalogue.
- Opoint data remains tenant/company/branch scoped and must only be exposed through approved Opoint APIs. MCP must never query Opoint D1 directly.
- The retired media product is not an MCP target. MCP cannot expose local media, Private/Vault files or playback history.
- No financial writes, payment initiation, ledger posting, refunds, credential changes, destructive operations or production deployments in the initial public tool set.
- Every tool must enforce authorization server-side, use bounded schemas, rate limits, request IDs, audit events and deterministic error handling.

## Readiness gaps before a public MCP endpoint

1. **Developer App registry:** development pre-registration, exact redirect allow-listing, owner-scoped revoke and CIMD metadata pinning now exist in source. Production registration and independent review are intentionally absent.
2. **OAuth authorization server:** OID now contains a separate, disabled-by-default Authorization Code + PKCE S256 implementation for development, resource-bound opaque tokens, consent, refresh rotation and revocation. OEnd proxies validated Authorization Server Metadata. Full OAuth interoperability, token replay, concurrency and cookie-mediated consent still require end-to-end tests.
3. **Public API contract:** the developer-platform document specifies API gateway requirements, but the inspected files do not establish that the initial versioned, scope-enforced public API surface is implemented.
4. **Audit and quota enforcement:** MCP must reuse the same authoritative app/user authorization, audit and rate-limit policy as its equivalent API operations. These controls need concrete verified implementations.
5. **Tool catalogue:** there is no verified published-tool registry with per-tool scope, audience, risk class, schema validation and versioning.
6. **Protocol and handler:** a stateless Streamable HTTP handler and focused tests now exist on the feature branch. Protected Resource Metadata, validated OID Authorization Server Metadata proxying, optional `clientInfo` handling and 401/403 authorization challenges are covered by tests. Full protocol interoperability and live endpoint behavior remain unverified.

## Proposed implementation sequence

### Phase A — foundations in OEnd/OID

- Inventory the actual D1 schema, Worker bindings, authentication routes and public API routes before designing migrations.
- Define the Developer App and OAuth grant data model with explicit development/production isolation.
- Extend OID only where needed to issue and revoke short-lived, MCP-resource-specific grants; do not weaken or repurpose existing login tokens.
- Implement OAuth authorization-code with PKCE, exact redirect URI matching, consent, revocation, refresh rotation and resource/audience binding.
- Implement protected-resource and authorization-server discovery metadata required by the selected MCP protocol revision.
- Add scope enforcement, quotas, rate limiting and minimised audit events.

### Phase B — versioned public API

- Publish only a small, explicitly approved set of read-only user-authorized API operations.
- Ensure each operation enforces tenant/product scope in its owning service.
- Add contract, abuse, authorization, privacy and integration tests before MCP wraps any operation.

### Phase C — MCP facade in OEnd

- The feature branch mounts a single HTTPS Streamable HTTP handler at the exact `/mcp` path on the existing OEnd API host; the feature flag stays false until identity and testing gates pass.
- Implement stateless `server/discover`, version/header validation, and tool discovery/calls against a fixed allow-listed registry; do not implement legacy session initialization.
- Map each tool to an existing public API operation; do not call internal databases or private Admin AI tools directly.
- Validate Origin, request size, content type, protocol headers/version and bearer token on every request.
- Return safe, structured errors and never include secrets or internal infrastructure details.
- Add protocol conformance, negative authorization, cross-tenant isolation, replay, rate-limit and audit tests.

### Phase D — controlled rollout

- Start with development-only app credentials and read-only tools.
- Test with a dedicated developer client, then an external MCP client.
- Keep production access disabled until OAuth, privacy, security and conformance gates pass.
- Publish public integration instructions through OHub only after the endpoint is verified.
- Do not deploy, migrate production databases, alter DNS, create production credentials or enable financial operations as part of the initial implementation.

## Initial candidate read-only tool groups

These are candidates, not approved or implemented tools:

- Otya public product and documentation discovery.
- Authenticated user's own basic profile, only with an explicit profile scope.
- User-authorized notification status/metadata, only after the notification API and consent model are verified.
- Read-only public OID identity status (first development candidate; `status:read`, source-only until the OID migration is applied to isolated development and a matching grant is issued).
- Opoint read-only company reports only after tenant and branch isolation is proven and separately consented.

Do not publish a generic `execute`, `admin`, `database_query`, `cloudflare_manage`, `github_write`, `send_email` or `make_payment` tool.

## Acceptance criteria

The MCP service is not complete until:

- a supported MCP client discovers and connects using the documented OAuth flow;
- tokens are resource/audience-bound, short-lived, revocable and scope-limited;
- unauthenticated, expired, wrong-audience and insufficient-scope requests fail closed;
- no public client can enumerate or invoke O Admin tools;
- tenant isolation is proven by automated tests;
- every tool has a narrow schema, documented data classification, rate limit and audit event;
- protocol conformance and abuse tests pass in CI;
- development deployment and endpoint behavior are independently verified;
- OHub documentation points to a real, tested endpoint.

## Operational rule

A merged PR, green CI run, or configured Worker is not proof of a production MCP deployment. Report implementation, CI validation, development deployment and production verification as separate states.


## Enterprise security and operations baseline

The following controlled documents are part of the acceptance baseline:

- [Enterprise security and governance model](MCP_ENTERPRISE_SECURITY_MODEL.md) — OAuth, token, scope, tool admission, data handling and release requirements.
- [Threat model](MCP_THREAT_MODEL.md) — trust boundaries, STRIDE-style threats and mandatory abuse tests.
- [Operations and release runbook](MCP_OPERATIONS_RUNBOOK.md) — rollout states, monitoring, incident response and rollback.
- [OID OAuth implementation plan](../auth-worker/docs/MCP_OAUTH_IMPLEMENTATION_PLAN.md) — target authorization-server contracts and verification matrix.

These documents define required controls; source implementation is not evidence of a live OAuth service or production operational readiness. The OID OAuth source and Space interfaces remain disabled and require isolated-development verification.


## OID OAuth source implementation added on the feature branch

The source now contains an additive OID authorization module and migration. The public authorization path returns users to a consent page on space.otya.site; the page reads the host-only session through an OEnd BFF and calls OID over the private service binding. Public account JWTs remain separate from opaque MCP access tokens. OID advertises pre-registration and Client ID Metadata Document support, and does not advertise Dynamic Client Registration.

The OID configuration flag OTYA_MCP_OAUTH_ENABLED=false and OEnd configuration flag OTYA_MCP_ENABLED=false both remain disabled. The additive OID schema is present in production according to the operations runbook; this is not evidence that the OAuth issuer is enabled.


## Consent and developer connection interface

The Space-only `/mcp/consent` page loads the authorization request through `/api/mcp/consent`. The BFF validates same-origin browser requests, uses existing host-only HttpOnly Otya session cookies, validates the signed-in account, and adds the OEnd service marker only on private OID binding calls. It never sends access or refresh tokens to browser JavaScript or the MCP client.

The Space-only `/developer-connections` page manages the authenticated user's development clients and OAuth grants using the existing `/api/account-session` BFF. Users can create a development client with exact redirect URIs, list and revoke their own applications, list grants and revoke individual grants. The first available scope is `status:read`.

The Otya ID and OEnd MCP feature flags remain false. Production activation of these interfaces remains prohibited until all acceptance gates pass.


## Product integration gates

See [MCP product integration roadmap](MCP_PRODUCT_INTEGRATION_ROADMAP.md) for the verified boundaries and acceptance gates for Opoint, Omy Play, OHub, Google Cloud/BigQuery and private owner services. No downstream product tools are approved by this phase.

The public status tool checks OID identity only. It does not probe O, O Admin or another private owner service.


## Private owner operations MCP — separate internal registry

The owner-only operations interface is hosted inside the existing OEnd `/internal/ai/*` boundary at `/internal/ai/mcp`. O reaches it only through its existing `CORE` service binding and `OTYA_AI_CORE_SERVICE_TOKEN`. O's existing owner-console authorization and elevated-session checks remain the user-facing authorization gate; the service token authenticates O as a backend service, not an OID user.

The internal registry is separate from the public Otya Cloud Connector. It exposes exactly four read-only tools:
- Firebase Remote Config metadata for the project currently pinned by OEnd/Otya ID (`otya-player`). Parameter values are withheld. The legacy ID must be verified against the active client's actual Google project and app registrations before changing it or adding credentials; retired media project references are not active setup instructions.
- Google Cloud Resource Manager metadata for `otya-hq` / project number `433947905280`, using only `projects.get`.
- Cloudflare Workers inventory metadata for the verified Otya account, using a separate read-only credential. No source, settings, logs, routes, bindings or secrets are read.
- GitHub repository metadata and the five latest Actions run summaries for the fixed Otya repository allowlist. No source, logs, artifacts, secrets or writes are exposed.

`MCP_INTERNAL_ENABLED = "false"` remains the default. The public Otya Cloud Connector remains independently gated by `OTYA_MCP_ENABLED = "false"`, and the OID OAuth issuer by `OTYA_MCP_OAUTH_ENABLED = "false"`. The live OEnd configuration has a Cloudflare read-only Secret Store binding. Firebase Remote Config, Google Cloud operations and GitHub reader credentials were absent from the live settings on 26 December 2026; no credential values were inspected. See the internal operations document for exact names and least-privilege setup. No new IAM grant, API enablement or MCP flag change is authorized by this documentation.

See [private owner operations and credential boundaries](MCP_INTERNAL_OPERATIONS.md).