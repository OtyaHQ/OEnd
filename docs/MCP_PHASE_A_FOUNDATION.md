# Otya Cloud Connector — Phase A implementation foundation

**Status:** implementation started on the feature branch; not deployed or enabled  
**Connector display name:** Otya Cloud Connector  
**Canonical service:** OEnd  
**Identity authority:** OID  
**MCP endpoint target:** https://api.otya.site/mcp  
**Protocol revision:** 2026-07-28

## Scope of this first slice

This change adds the Otya Cloud Connector, implemented as an OEnd-hosted, stateless Streamable HTTP MCP server and routes the exact /mcp path on the existing OEnd API host. The endpoint is disabled by default through OTYA_MCP_ENABLED=false. No new Worker, public host, DNS record, second identity provider, or separate backend is introduced.

The MCP server advertises the display name **Otya Cloud Connector** and the programmatic identity `otya-cloud-connector`. The initial tool catalogue contains one read-only tool:

- otya_public_service_status — returns operational/degraded status for the shared OID identity service only. It requires `status:read` and does not probe O or other private owner services.

The handler supports server/discover, tools/list, tools/call and ping. It uses the current MCP stateless request metadata and required HTTP headers. It does not implement legacy initialize/session semantics, SSE streams, resources, prompts, subscriptions, or write tools in this slice.

## Protected Resource Metadata and OID verification contract required before activation

OEnd serves the resource metadata document at `GET https://api.otya.site/.well-known/oauth-protected-resource/mcp` when the MCP feature is enabled. It declares the canonical resource `https://api.otya.site/mcp`, the OID authorization-server issuer `https://api.otya.site`, the minimum `status:read` scope, and bearer-header transport. OEnd also proxies `GET https://api.otya.site/.well-known/oauth-authorization-server` to OID through the private service binding and validates the returned issuer and public OAuth endpoint URLs. OID must implement the corresponding Authorization Server Metadata and OAuth endpoints before clients can complete authorization. Public OAuth endpoints are exposed under `https://api.otya.site/v1/auth/mcp/*`; the token verifier remains service-binding-only.

The implementation follows the MCP 2026-07-28 request metadata rules: `protocolVersion` and `clientCapabilities` are required on every request, while `clientInfo` is optional and must never be treated as an authentication signal.

## OID verification contract required before activation

OEnd deliberately does not validate OID user-access JWTs itself. Every MCP request must be authenticated by the existing OID service binding using a dedicated resource-server verification endpoint:

- Request: POST https://oid/auth/mcp/verify
- Header: Authorization: Bearer <MCP access token>
- JSON body: {"resource":"https://api.otya.site/mcp"}
- Successful response must contain ok=true, token_type="mcp", resource equal to the requested MCP resource, client_id, environment ("development" or "production"), scopes (string array), and expires_at (Unix seconds).

OID must validate the token issuer, signature, expiry, resource/audience, client identity, environment, grant status and scopes. An ordinary OID account access token must not be accepted as an MCP token. OEnd independently checks the returned resource, token type, client identifier, environment, scope format and expiry. Until the OID endpoint exists and the assertion matches this contract, OEnd returns 503 or 401 and does not invoke tools.

## Security controls in this slice

- OTYA_MCP_ENABLED must be explicitly set to "true"; its Wrangler default is false.
- The handler accepts POST only, validates Origin when supplied, and applies a strict request-size limit.
- The MCP protocol version and method headers must match the JSON-RPC body. Tool calls also require a matching Mcp-Name header.
- Protected Resource Metadata is served from the RFC 9728 path. Invalid/missing bearer tokens receive a 401 resource-metadata challenge; insufficient tool scopes receive a 403 `insufficient_scope` challenge.
- Every request is verified through OID; no user identity is inferred from caller-supplied fields.
- Rate limits are applied by source IP and verified developer client.
- Authenticated requests are written to mcp_request_audit. The audit row contains request ID, client ID, environment, protocol version, RPC method, tool name, outcome and HTTP status only. It does not store bearer tokens, tool arguments, emails or returned data.
- If rate limiting or the D1 audit insert is unavailable, the request fails closed.
- The first tool is read-only. Public MCP does not expose O Admin, Cloudflare/GitHub administration, secret storage, production deployments, payments, or direct database access.

## Required work before a development connection

1. Implement the OID authorization-server metadata, dedicated MCP resource-token verifier and development OAuth flow. Public OAuth endpoints must use the existing `/v1/auth/*` mapping; keep the verifier service-binding-only.
2. Implement and verify Developer App registration, scope grants, token expiry/revocation and exact resource binding.
3. Apply migration 0014_mcp_request_audit.sql to the development D1 database through the approved migration process.
4. Configure a development MCP client and verify Origin behavior, protocol conformance, scope filtering, rate limits, audit rows and status-tool results.
5. Run the OEnd test, typecheck, lint and config/migration validation suites.
6. Keep production disabled until all acceptance criteria in MCP_IMPLEMENTATION_READINESS.md are met.

Merging this branch or passing CI does not deploy the endpoint. Applying the migration to production, enabling production OAuth, changing DNS, or deploying the Worker requires a separate reviewed release decision.


## Public tool data boundary

The initial `otya_public_service_status` tool checks the shared OID identity surface only. It does not probe O, O Admin or another private owner service. Private owner-service availability and administrative telemetry remain outside the public developer tool catalogue.


## Product admission policy

The public tool catalogue remains status-only. Opoint business reporting, Omy product metadata, OHub discovery and Google Cloud/BigQuery are not connected by this phase. Each requires an owner-approved API contract, least-privilege scope mapping, service-side authorization and security tests. See [MCP product integration roadmap](MCP_PRODUCT_INTEGRATION_ROADMAP.md).
