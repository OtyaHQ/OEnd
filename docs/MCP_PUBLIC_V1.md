# Otya MCP — public transport v1

## Status

The first implementation slice lives in OEnd on branch \`feat/mcp-stateless-public-mcp-v1\`. It is not production-enabled and has not been deployed. The endpoint returns 404 unless the runtime flag \`MCP_PUBLIC_ENABLED\` is explicitly set to the string \`true\`.

The endpoint is hosted by the existing OEnd Worker. It does not create a second backend, identity provider, database, or public Worker.

## Protocol

The stateless transport supports:

- MCP \`2026-07-28\`: \`server/discover\`, \`tools/list\`, and \`tools/call\`; per-request version/capability metadata; and the \`Mcp-Method\` / \`Mcp-Name\` header consistency checks.
- MCP \`2025-11-25\`: legacy \`initialize\` handshake followed by stateless \`tools/list\` and \`tools/call\` requests.

The 2026-07-28 implementation does not create transport sessions and does not expose the legacy server-initiated SSE channel. It returns JSON responses to POST requests.

## Initial public tools

| Tool | Purpose | Access |
| --- | --- | --- |
| \`otya_public_catalog\` | Public-safe Otya product overview and docs entry point | Read-only, no user data |
| \`otya_public_status\` | Sanitized aggregate health for the OEnd API path, OID reachability and O health | Read-only, no user data |

No tool exposes owner/admin access, account records, internal databases, Cloudflare/GitHub administration, credentials, arbitrary shell or SQL execution, financial operations, or production deployment.

The catalogue intentionally omits private owner functionality. The status tool returns only \`operational\` / \`degraded\` states and a check timestamp. OID is probed using an unauthenticated request that must return 401; this verifies that its authentication boundary is active without returning account data.

## Runtime safeguards

Before the endpoint can be enabled:

1. \`MCP_PUBLIC_ENABLED\` must be deliberately set to \`true\`.
2. The existing OEnd \`RATE_LIMITER\` binding must be available. The handler fails closed if the binding or client IP is missing, or if the limiter errors. It uses the configured OEnd per-IP limit.
3. Requests must be HTTPS JSON POSTs, at most 64 KiB.
4. The handler validates the HTTP Origin against \`https://api.otya.site\` plus any exact origins listed in \`MCP_ALLOWED_ORIGINS\`.
5. The handler validates protocol version metadata and the 2026 method/name headers against the JSON-RPC body.
6. The tool registry is a fixed allowlist. Unknown names and unexpected arguments are rejected.
7. Logs contain only a request correlation ID, tool name and outcome; no request bodies, credentials or provider payloads are recorded.

The only intended address after deployment and enablement is \`https://api.otya.site/mcp\`. This URL is not available for MCP use until the feature flag is enabled in a separately reviewed deployment.

## Authentication roadmap

This first slice is deliberately public and contains no user-specific data. It does not accept OID account access tokens as MCP credentials.

Do not add user-authorized or privileged tools until OEnd/OID implements and tests the dedicated OAuth resource-server boundary: developer app registration, exact redirect URI handling, Authorization Code + PKCE, audience/resource-bound tokens, issuer/expiry/client validation, explicit scopes and consent, refresh-token rotation/revocation, per-tool authorization, quotas and durable security audit events.

OID remains the identity authority. Ordinary OID account JWTs must not be treated as MCP access tokens. O Admin tools, service credentials and infrastructure secrets must never enter the public MCP registry.

## Validation

Run the repository test suite and static checks from an OEnd checkout:

\`\`\`bash
npm test
npm run typecheck
npm run lint
npm run validate:config
npm run verify:migrations
\`\`\`

A passing local test suite is not proof of a development or production deployment. Keep those states separate and verify the endpoint independently after an approved rollout.
