# OID implementation plan — OAuth for Otya Cloud Connector

**Status:** development-only source implementation on the Otya Cloud Connector feature branch; not deployed or enabled  
**Owner:** OID  
**Resource server:** OEnd at `https://api.otya.site/mcp`

## 1. Role separation

OID is the OAuth authorization server and sole account identity authority. OEnd is the MCP protected resource and transport. Product APIs remain responsible for final record-level and tenant-level authorization.

The existing OID account JWT and refresh-token/session lifecycle remains unchanged. Never reinterpret an account JWT as an MCP token. The MCP OAuth subsystem is additive and isolated by schema and route; `OTYA_MCP_OAUTH_ENABLED=false` remains set until isolated-development tests pass.

## 2. Discovery contracts

OEnd must publish OAuth Protected Resource Metadata at:

`GET https://api.otya.site/.well-known/oauth-protected-resource/mcp`

The document identifies the exact resource URI and the OID authorization server. OEnd now serves the Protected Resource Metadata contract from source; the metadata advertises `https://api.otya.site` as the authorization-server issuer. OID must publish Authorization Server Metadata at `https://api.otya.site/.well-known/oauth-authorization-server` with the real authorization, token and revocation endpoints, supported grant/response types, `code_challenge_methods_supported: ["S256"]`, scopes and `authorization_response_iss_parameter_supported: true` if it emits `iss`. The metadata must not advertise an endpoint or feature that is not implemented.

The current MCP authorization specification requires clients to bind each authorization attempt to the issuer in validated metadata and validate any authorization-response `iss` exactly before sending a code to a token endpoint (RFC 9207). OID must return its exact issuer string in successful and error authorization responses.

The MCP endpoint's 401 response must include a `WWW-Authenticate` challenge containing the protected-resource metadata URL. Validate the metadata and endpoint URLs against the canonical Otya origins. The authorization-server metadata proxy fails closed unless the issuer, authorization endpoint, token endpoint, revocation endpoint and S256 PKCE support exactly match the Otya contract.

## 3. OAuth flow

Use Authorization Code with PKCE S256. Require state and exact registered redirect URI matching. Bind the authorization request and resulting code to:
- client ID and client status;
- OID user ID and active account state;
- exact MCP resource URI;
- environment (development or production);
- the exact requested and consented scopes;
- redirect URI and PKCE challenge;
- expiry and single-use status.

Use short-lived single-use authorization codes. Exchange requires the matching client ID, redirect URI, resource and PKCE verifier. Never issue an access token in the authorization redirect.

The consent screen must display the verified app identity, resource, scopes and data categories. Store user consent as a revocable grant. Do not silently approve new scopes during refresh. A revoked user grant or disabled app blocks future token exchange and resource verification.

For public clients, rotate refresh tokens on every successful refresh and detect reuse of an invalidated token. Revoke the active refresh-token family on replay. Bind refresh grants to the same client, user, resource, environment and original approved scopes.

## 4. Proposed routes

These routes now have source handlers, but are not live until the OID feature flag is enabled after isolated-development testing. OEnd's public API gateway maps `/v1/auth/*` to OID's private `/auth/*` routes:
- Public `GET https://api.otya.site/v1/auth/mcp/authorize` → OID `GET /auth/mcp/authorize`: validates authorization parameters, active OID user session and consent; redirects only to a registered URI.
- Public `POST https://api.otya.site/v1/auth/mcp/token` → OID `POST /auth/mcp/token`: exchanges a valid authorization code or rotates a refresh token.
- Public `POST https://api.otya.site/v1/auth/mcp/revoke` → OID `POST /auth/mcp/revoke`: revokes an access/refresh token or entire grant.
- Private `POST /auth/mcp/verify` → OID service-binding route only: verifies the MCP access token and returns only the minimum assertion needed by OEnd: `ok`, `token_type`, `resource`, `client_id`, `environment`, `scopes`, and `expires_at`. Never publish this verifier through `/v1/auth`.
- Public `GET https://api.otya.site/.well-known/oauth-authorization-server` → OEnd proxies to OID's private `GET /.well-known/oauth-authorization-server`; the issuer identifier is exactly `https://api.otya.site`.

Protect the private verifier with the OID service-binding boundary and an independent OEnd service identity check. Do not expose token introspection details to anonymous internet callers. Apply request limits to authorize, token, revoke and verify separately.

## 5. Proposed persistent model

Implement an additive OID migration after confirming the production schema, D1 compatibility, backup and rollback process. Suggested tables:

- `mcp_oauth_clients`: immutable client ID, owner user ID, name, environment, exact redirect URI set, approved scope ceiling, status, creation/update/revocation timestamps.
- `mcp_oauth_grants`: user, client, exact resource, environment, approved scopes, consent timestamp/version, status and revocation timestamp.
- `mcp_oauth_codes`: SHA-256 code hash, grant/client/user references, exact redirect URI, resource, scope snapshot, PKCE S256 challenge, expiry and consumed timestamp.
- `mcp_oauth_tokens`: token hash, token type, token-family/grant references, resource, environment, scope snapshot, expiry, revoked/replaced metadata and minimal last-used metadata.
- `mcp_oauth_security_events`: minimized event metadata for app changes, consent, token exchange, rotation, replay, revocation and verifier rejection.

Store cryptographically random opaque token values only once in the response. Persist hashes. Use uniqueness constraints and conditional updates to make authorization-code consumption and refresh rotation atomic. Store no bearer or authorization-code plaintext in logs.

## 6. Registration policy

Start with owner-authenticated manual development app pre-registration. The registered owner may manage only their own apps. Production apps require separate review and explicit production enablement.

For third-party clients, prioritize Client ID Metadata Documents (CIMD) under the MCP 2026-07-28 client-registration rules: require HTTPS client IDs containing a path, fetch with strict timeouts and response-size limits, validate JSON structure, require the document client_id to match its URL exactly, bind credentials to the authorization-server issuer, and validate each redirect URI against the fetched metadata. Cache only according to validated HTTP cache headers and guard against SSRF and DNS rebinding. If a client has previously pre-registered credentials for this issuer, use those first.

Do not implement Dynamic Client Registration in the first release: it is deprecated in the current MCP specification and retained for backwards compatibility. Do not accept arbitrary redirect URI patterns.

Public clients do not receive client secrets. Any future confidential client type must use a supported client-authentication method and secret manager; it must never embed credentials in a public application.

## 7. Verification behavior

For every MCP access-token verification, OID checks token hash, type, status, expiry, client status, grant status, exact resource, environment and approved scope snapshot. The verifier returns no account email, profile, refresh token or raw token. An unknown, malformed, revoked, expired, wrong-resource or disabled-client token fails closed.

The verifier must not accept an ordinary OID session JWT, legacy bearer, refresh token, or a token issued for a different environment/resource.

## 8. Required test matrix

- Valid dev token: exact resource/client/environment/scopes.
- Ordinary OID access JWT, refresh token, unknown token and malformed token: rejected.
- Wrong resource, wrong environment, expired, revoked token, disabled app or revoked grant: rejected.
- Code reuse, expired code, mismatched redirect URI, mismatched client and incorrect PKCE verifier: rejected.
- Missing or non-S256 PKCE: rejected.
- Redirect URI differs by a trailing slash, query, host, scheme or case: rejected unless exact registered value.
- Refresh rotation succeeds once; old token replay revokes its active family.
- Scope/resource cannot be increased through refresh.
- Concurrent code or refresh reuse has exactly one successful consumer.
- OEnd service identity mismatch: verifier rejected.
- OID/D1 unavailable: no token is minted and OEnd fails closed.

## 9. Normative references

- [MCP Authorization — 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
- [MCP Client Registration — 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration)
- [MCP Base Protocol — 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic)
- [OAuth 2.1 Security Best Current Practice — RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html)
- [OAuth Resource Indicators — RFC 8707](https://www.rfc-editor.org/rfc/rfc8707.html)
- [OAuth Protected Resource Metadata — RFC 9728](https://www.rfc-editor.org/rfc/rfc9728.html)
- [Proof Key for Code Exchange — RFC 7636](https://www.rfc-editor.org/rfc/rfc7636.html)
- [Authorization Server Issuer Identification — RFC 9207](https://www.rfc-editor.org/rfc/rfc9207.html)

## 10. Rollout

Build and test in an isolated development D1 and Worker environment first. Do not apply this migration to production or expose production OAuth endpoints until product, privacy and security reviews are complete. Development acceptance requires automated tests, migration integrity, consent walkthrough, revocation proof and end-to-end OEnd service-binding verification.


## Implementation status update — 2026-12-15

A first OID OAuth development implementation now exists in source on the Otya Cloud Connector feature branch:

- Additive OID tables for development clients, authorization transactions, grants, single-use authorization codes, hashed access/refresh tokens and minimized OAuth events.
- Owner-scoped manual development client registration and revocation, plus validated Client ID Metadata Document resolution.
- Authorization Code + PKCE S256 with exact redirect matching, resource indicators, state and issuer identification.
- A Space-hosted consent journey through an OEnd-only BFF. The user account remains on the existing host-only cookie session; account tokens do not appear in URLs or browser JavaScript.
- Opaque resource-bound access tokens, ten-minute expiry, rotating refresh tokens, refresh-family replay revocation and a private OEnd-only resource verifier.
- User grant listing/revocation and hourly cleanup with one-year OAuth event retention.

This is source implementation, not a live authorization server. The OID flag remains false, the new migration is not applied, and no OID Worker or production database has been deployed or changed. Typecheck, contract tests and isolated-development end-to-end tests are required before enabling it.


## Space consent and account connection interfaces

The feature branch now includes a Space-hosted `/mcp/consent` screen and an OEnd same-origin BFF route at `/api/mcp/consent`. The browser sends only the opaque authorization transaction ID and the user's approve/deny decision. The BFF reads the existing host-only Otya session cookies server-side, validates the current account, and calls OID through the private service binding with the `x-otya-service: oend` marker. It strips secrets from the browser-visible response.

The Space-hosted `/developer-connections` page uses the existing account-session BFF for owner-scoped development app and grant management. OID's metadata, verifier and consent context/respond endpoints are blocked from the public `/v1/auth/*` gateway. The raw OID metadata route is accepted only through OEnd's private service binding.


## Atomic token state transitions

OID uses Cloudflare D1 `batch()` transactions when storing an access/refresh token pair and rotating a refresh token. Refresh rotation consumes the old token and inserts both replacement tokens in one transaction. Each replacement insert selects from the old token row only when the guarded update changed its revocation/replacement fields, so a concurrent replay cannot create a replacement pair after losing the race. The whole batch rolls back on SQL failure.


## Product-side integration gates

No Opoint, Omy Play, OHub or Google Cloud/BigQuery tools are admitted by the current implementation. Their required service-side contracts, ownership checks and security evidence are documented in [the product integration roadmap](../../docs/MCP_PRODUCT_INTEGRATION_ROADMAP.md).
