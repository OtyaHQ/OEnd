# Otya MCP implementation readiness

**Status:** public-safe stateless MCP transport implemented on feature branch; production remains disabled; dedicated OAuth/resource-server foundation is still outstanding  
**Canonical service owner:** OEnd  
**Identity authority:** OID  
**Platform owner:** Otya OS  
**Public developer documentation:** OHub  
**Private owner assistant:** O  
**Review date:** 2026-11-22

## Decision

Build the Otya MCP server as a capability-limited interface inside OEnd. Do not create a second backend, a second identity provider, a separate public AI product, or a new Worker solely to host MCP.

Canonical names are Otya OS, OEnd, OID, O, Opoint, Omy Play and OHub. MCP is an OEnd capability, not a separate product brand.

## Repository evidence

The current OEnd developer-platform specification defines OTYA MCP as an optional AI/agent interface over explicitly published developer tools and scopes, separate from private Admin AI tools. It places MCP after app registration, OAuth/scopes, API contracts, audit logs, webhooks and SDK foundations in the rollout order.

The current OEnd runtime is `oend`, configured in `wrangler.toml`, with the API host routed to the OEnd Worker. It has service bindings to `oid`, `o`, `opoint` and `omy-play`. OID is the shared identity service.

The repository inspection did not locate an implemented MCP transport, JSON-RPC `initialize`, `tools/list`, `tools/call` handler, MCP endpoint, or dedicated MCP OAuth resource-server implementation. The developer-platform document is a product/architecture specification, not proof of a working MCP service.

## Existing security boundaries to preserve

- OID remains the identity authority; MCP must not invent a parallel account system.
- OID's ordinary account access JWT must not automatically be accepted as an MCP token. MCP needs a token whose issuer, audience/resource, expiry, client identity and granted scopes are validated for the MCP resource.
- Public Developer Apps and their OAuth grants remain separate from O Admin/Command Center authorization.
- O remains owner-only. No private owner tools, support inbox, Cloudflare/GitHub administrative actions, infrastructure secrets or owner memory may appear in the public MCP tool catalogue.
- Opoint data remains tenant/company/branch scoped and must only be exposed through approved Opoint APIs. MCP must never query Opoint D1 directly.
- Omy Play remains local-first. MCP cannot expose local media, Private/Vault files or playback history.
- No financial writes, payment initiation, ledger posting, refunds, credential changes, destructive operations or production deployments in the initial public tool set.
- Every tool must enforce authorization server-side, use bounded schemas, rate limits, request IDs, audit events and deterministic error handling.

## Readiness gaps before a public MCP endpoint

1. **Developer App registry:** no verified implementation was found for app registration, environment separation, redirect URI allow-listing, credential rotation/revocation or app ownership.
2. **OAuth authorization server:** the existing OID user login/JWT contract is not, by itself, evidence of the MCP OAuth authorization-code + PKCE flow, resource indicators/audience binding, protected-resource metadata, consent, scope grants or refresh-token lifecycle for third-party clients.
3. **Public API contract:** the developer-platform document specifies API gateway requirements, but the inspected files do not establish that the initial versioned, scope-enforced public API surface is implemented.
4. **Audit and quota enforcement:** MCP must reuse the same authoritative app/user authorization, audit and rate-limit policy as its equivalent API operations. These controls need concrete verified implementations.
5. **Tool catalogue:** there is no verified published-tool registry with per-tool scope, audience, risk class, schema validation and versioning.
6. **Protocol implementation:** no verified Streamable HTTP MCP endpoint or protocol conformance tests were found.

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

- Add a single HTTPS Streamable HTTP endpoint under the OEnd API host after confirming the exact public route and compatibility policy.
- Implement protocol initialization/version negotiation and tool discovery/calls against a fixed allow-listed registry.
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
- Read-only public service status.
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


## Implementation checkpoint — 2026-12-15

A first, deliberately restricted implementation has been added on branch `feat/mcp-stateless-public-mcp-v1`:

- `src/lib/mcp-public.mjs` implements a stateless JSON-RPC HTTP endpoint for MCP `2026-07-28`, plus legacy `2025-11-25` initialize/list/call compatibility.
- `src/production-router.mjs` routes `https://api.otya.site/mcp` through the existing OEnd Worker; no separate Worker or backend is created.
- `wrangler.toml` explicitly sets `MCP_PUBLIC_ENABLED = "false"`. Production remains closed until a separately reviewed enablement.
- The allowlisted tools are limited to public product catalogue information and sanitized aggregate status. Both are read-only and accept no arguments.
- The handler validates request size, JSON-RPC shape, supported protocol version, 2026 request metadata, HTTP method/name headers, Origin, content type, and the existing per-IP rate limiter. It fails closed when rate limiting is unavailable.
- `test/mcp-public.test.mjs` covers protocol discovery, tool listing/calls, metadata/header mismatch, Origin restrictions, rate limiting, body size, legacy compatibility and disabled-by-default behavior.

This checkpoint is not the completion of the overall MCP project. It does not implement Developer App registration, OAuth Authorization Code + PKCE, resource-bound token issuance/validation, scopes, user consent, refresh-token lifecycle, per-tool user authorization or durable privileged audit events. No account-specific or administrative tools have been exposed, and no production deployment or enablement has been performed.

Next engineering phases remain: validate this branch in CI, implement the dedicated OID/OEnd OAuth resource-server boundary, then add individually approved read-only product integrations with tenant isolation and audit coverage. Production write tools remain out of scope until those controls are independently verified.


## Implementation checkpoint — private provider operations (2026-12-15)

A separate internal MCP interface has been added to the same feature branch:

- `src/lib/ai-internal-api.mjs` handles `/internal/ai/mcp` only after the existing `OTYA_AI_CORE_SERVICE_TOKEN` check. It is rate-limited, body-bounded, validates MCP `2026-07-28` metadata and request headers, and has a fixed two-tool allowlist.
- `ai-worker/src/internal-mcp-client.mjs` calls it only over O's existing `CORE` service binding with the internal service token.
- `ai-worker/src/console-tools.mjs` routes private owner questions to the Firebase Remote Config and Google Cloud metadata tools. The existing owner console authorization remains the user-facing owner gate.
- Firebase Remote Config uses a separate optional `FIREBASE_REMOTE_CONFIG_SERVICE_ACCOUNT_JSON` secret (not the FCM sender identity), checks project identity against `otya-player`, uses the Remote Config read scope and returns parameter names/counts/version metadata only. Parameter values are withheld.
- Google Cloud uses a distinct optional `GCP_OPERATIONS_SERVICE_ACCOUNT_JSON` secret, checks project identity against `otya-hq` and project number `433947905280`, and calls only Resource Manager `projects.get` using a read-only OAuth scope. It does not enumerate resources or inspect/change IAM.
- Cloudflare Workers inventory uses a separate optional `CLOUDFLARE_READONLY_API_TOKEN` and a verified `CLOUDFLARE_ACCOUNT_ID`. It calls only the current account List Workers metadata endpoint, first page capped at 50; it does not read source, settings, logs, routes, bindings or secrets. The account ID remains an empty placeholder and the tool reports `setup_required` until configured.
- GitHub uses a separate optional `GITHUB_READONLY_TOKEN`, restricted to a fixed Otya repository allowlist with repository Metadata Read and Actions Read. It reads repository metadata and at most five latest Actions run summaries; it does not read source, logs, artifacts or secrets, or perform writes.
- `wrangler.toml` has `MCP_INTERNAL_ENABLED = "false"` and `MCP_PUBLIC_ENABLED = "false"`. All four provider reader secrets are optional in the guarded deployment workflow and have not been created or uploaded.
- `test/ai-internal-mcp.test.mjs` and `ai-worker/test/internal-mcp-client.test.mjs` cover service-token access, disabled-by-default behavior, protocol headers, provider allowlists, secret/project separation, metadata-only responses, GitHub repository selection and negative paths. `validate-config.mjs` checks both flags, approved Google project identifiers, the Cloudflare account-ID format/empty placeholder and separate reader-secret wiring.

This is implementation on a draft branch, not a deployed internal integration. No Firebase IAM changes, Google Cloud IAM changes, service-account creation, service-account key upload, API enablement, production flag change or production deployment has been performed. Before enablement, independently inspect the Firebase account's existing IAM grants and use a dedicated, minimally privileged GCP operations identity. Prefer Workload Identity Federation/short-lived credentials over a user-managed service-account key.

The internal tools remain separate from the public MCP registry. They do not yet provide general Google Cloud administration, Firebase Admin operations, resource browsing, IAM, billing, Cloud Build, storage, databases or deployment actions.
