# Otya Cloud Connector — enterprise security and governance model

**Status:** required design baseline; not a declaration that every control is implemented  
**System owner:** OEnd  
**Identity and authorization authority:** OID  
**Public endpoint:** `https://api.otya.site/mcp`  
**Default posture:** disabled until development acceptance gates pass

## 1. Security objectives

Otya Cloud Connector is a capability broker, not an administrator console or a general-purpose execution engine. It exposes only deliberately published operations from Otya services. It must preserve the ownership, tenant boundaries and data controls of the service that owns each record.

The baseline is zero-trust at the tool boundary: authenticate every request, authorize every operation, validate every argument, enforce the owning service's authorization again, and record a minimized audit event. A successful MCP connection is not blanket permission to every tool.

OID remains the single identity authority. OEnd owns the MCP transport and tool registry. The authorization-server issuer is `https://api.otya.site`; public OAuth routes use the existing `/v1/auth/*` gateway mapping, while token verification remains private over the OID service binding. O, Opoint, Omy Play and other product services remain the owners of their respective data and business rules. Public developer access and private O Admin access are separate security domains.

## 2. OAuth and token requirements

The target authorization model is OAuth 2.1 Authorization Code with PKCE using `S256`. Do not use implicit flow, password grant, wildcard redirects, or account JWTs as MCP access tokens. The implementation baseline follows the [MCP 2026-07-28 authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) and [base protocol](https://modelcontextprotocol.io/specification/2026-07-28/basic), plus the relevant OAuth security standards including [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html), [RFC 8707](https://www.rfc-editor.org/rfc/rfc8707.html), [RFC 9728](https://www.rfc-editor.org/rfc/rfc9728.html), [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636.html) and [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207.html).

The implementation must provide:
- Exact string matching against pre-registered redirect URIs. Only the narrowly defined localhost-port exception for native applications may be supported.
- A one-time, short-lived authorization code bound to the user, client, redirect URI, PKCE challenge, exact resource URI, environment and approved scopes.
- Explicit user consent identifying the client, requested scopes and data access. Consent is stored as a revocable grant.
- Resource indicators (RFC 8707). The `resource` parameter is present in both authorization and token requests. The token is valid only for `https://api.otya.site/mcp`, and scope/resource bindings cannot be widened during refresh.
- Authorization-server issuer binding and mix-up protection using RFC 9207. Record the issuer from validated metadata with the PKCE/state transaction; compare any returned `iss` exactly before sending an authorization code to a token endpoint. The OID authorization server should emit `iss` on success and error responses and advertise `authorization_response_iss_parameter_supported: true` if it does so.
- OAuth Protected Resource Metadata at `https://api.otya.site/.well-known/oauth-protected-resource/mcp`; the resource metadata must resolve to the real OID authorization-server metadata. Return a 401 `WWW-Authenticate` challenge with the metadata URL and minimum required scope, and a 403 `insufficient_scope` challenge for known tools whose grant lacks required scopes.
- Short-lived access tokens (target maximum: 10 minutes) and refresh-token rotation with replay detection for public clients. Store token hashes, not raw bearer values.
- Revocation by user, app owner, or security operator. Revoking a client or grant must invalidate refresh use immediately and access tokens no later than their short expiry.
- OID resource-token verification through the private Worker service binding. OEnd must never validate an ordinary OID account JWT as a substitute.

MCP discovery must implement OAuth Protected Resource Metadata (RFC 9728) at the resource-specific well-known path and advertise an OID authorization server with PKCE S256 support. OEnd proxies `/.well-known/oauth-authorization-server` through its private OID service binding and validates the issuer and canonical public OAuth endpoint URLs before returning metadata. Authorization Server Metadata must be consistent with the endpoints actually implemented. Do not advertise optional capabilities before they work.

## 3. App lifecycle and environments

Begin with manually reviewed development applications. Each app has an immutable client ID, owner identity, human-readable name, verified redirect URI list, requested/approved scopes, environment, status, creation time and last-rotation/revocation metadata.

Follow the MCP client-registration priority: use known pre-registration where configured; support Client ID Metadata Documents (CIMD) for third-party clients after validating the HTTPS document, exact `client_id`, metadata structure, redirects and server binding; prompt for reviewed pre-registration if neither is available. Dynamic Client Registration is deprecated by the current MCP specification and should not be implemented in the first release.

Development and production are separate registrations and separate grants. A development app cannot exchange a development authorization code for a production token.

Client secrets are not issued to public clients. Confidential clients must use a supported confidential-client authentication method and retain secrets only in an approved secret manager. See the [MCP client registration requirements](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration).

## 4. Scope and tool policy

Scopes are nouns/actions for bounded capabilities, not broad roles. Initial examples are:
- `status:read` — public operational status.
- `profile:read` — only the authenticated user's approved basic profile.
- `notifications:read` — only the authenticated user's permitted notification metadata.
- Product scopes such as `opoint:reports:read` may be considered only after the owning API enforces tenant, company and branch membership.

Every tool must declare a stable name and version, owner service, input schema, required scopes, resource, risk tier, data classification, rate limit, timeout, idempotency behavior, audit event name and human-readable description. The registry is fixed and allow-listed in code or controlled configuration. Never expose a generic `execute`, `admin`, `sql`, `database_query`, `shell`, `cloudflare_manage`, `github_write`, `send_email` or `make_payment` capability.

Risk tiers:
- **T0 — public/read-only:** public status and public product information.
- **T1 — personal/read-only:** the authenticated user's own account data, with explicit consent and narrow scopes.
- **T2 — organization/tenant read:** company or branch data, only after authoritative tenant-membership tests and service-side enforcement.
- **T3 — consequential writes:** payments, financial records, communications, account security and other externally consequential actions. Not part of the initial public connector; requires separate design, explicit confirmation and step-up authorization.
- **T4 — privileged administration/destructive:** secrets, infrastructure, deployment, identity administration, direct databases and O Admin. Never published through public MCP.

## 5. Data isolation and validation

The tool layer must not query product D1 databases directly. It calls a versioned API owned by the relevant product service. That API independently checks the user, app, tenant, company, branch and record-level authorization.

Every input uses a closed JSON Schema with bounded strings, arrays, integer ranges and payload sizes. Reject unknown properties, unsafe URLs, path traversal, unbounded pagination and arbitrary query expressions. No tool may accept a caller-supplied user ID as proof of ownership.

Returned fields must be explicitly allow-listed and classified. Do not return credentials, raw tokens, private keys, secret-store values, private media, private owner data or internal infrastructure configuration.

## 6. Abuse prevention and reliability

Apply separate edge limits by source IP, verified client and sensitive tool. Add per-app daily quotas and per-user limits before broad release. Use bounded request bodies, strict timeouts and cancellation for downstream work. Retry only idempotent reads; write operations would require an idempotency key and duplicate-suppression design before approval.

Fail closed when OID verification, authorization data, rate limiting or required audit persistence is unavailable. Do not silently downgrade to anonymous or ordinary account-token access. Return stable, non-sensitive error codes; do not expose stack traces, SQL errors, internal hostnames or token-validation details.

## 7. Audit, privacy and retention

Record request ID, timestamp, client ID, environment, user/grant reference where approved, protocol method, tool name, authorization outcome, status, latency and downstream service. Never record bearer tokens, refresh tokens, authorization codes, PKCE verifiers, raw tool arguments, returned records, passwords or secrets.

Set and document retention periods, access restrictions and deletion handling before storing personal or tenant-level audit references. Restrict audit access to authorized operational/security roles. Security dashboards must aggregate events without copying payload content.

## 8. Secure delivery and change governance

A tool is not admitted by code convenience. Its owner supplies an API contract, data classification, scope mapping, threat assessment, tenant-isolation proof and rollback plan. Security review approves the risk tier and test evidence.

Required automated checks include:
- Protocol, schema, OAuth and discovery conformance tests.
- Positive and negative auth tests for missing, expired, revoked, malformed, wrong-resource and insufficient-scope tokens.
- PKCE S256, exact redirect URI, authorization-code single-use, refresh rotation and replay tests.
- Cross-user and cross-tenant isolation tests.
- Rate-limit, body-limit, timeout, audit-failure and dependency-failure tests.
- Static analysis, dependency and secret scanning, migration integrity and reproducible build checks.

Protect the default branch with required reviews and required CI checks in GitHub settings. Use least-privilege CI permissions, pinned third-party actions, protected deployment environments and a separate human-approved production release. A passing pull request does not itself authorize a production deployment.

## 9. Release gates

1. **Foundation:** protocol handler and tests merged while disabled.
2. **OID development authorization:** client registry, consent, PKCE, resource-bound tokens, verifier, revocation and discovery tested in an isolated development environment.
3. **Read-only development:** only T0 tools enabled; audit, quotas and incident runbook verified.
4. **Personal-data development:** T1 tools admitted one at a time after privacy and ownership tests.
5. **Tenant pilot:** T2 requires product-owner approval and cross-tenant tests.
6. **Production:** separate approval after security review, operational readiness, backup/restore validation, alerting and rollback rehearsal.

No stage implies approval for the next stage. Until the relevant gate is signed off, `OTYA_MCP_ENABLED=false` remains the production setting.
