# Otya Cloud Connector — threat model

**Status:** initial STRIDE review for the disabled implementation foundation  
**Review boundary:** OEnd MCP transport, OID authorization, tool registry and downstream Otya APIs

## Assets to protect

OID account identities and sessions; OAuth client registrations; user consent and grants; authorization codes and access/refresh tokens; scope and tenant membership; Opoint company/branch data; user profiles and notification metadata; service credentials; minimized security audit records; production runtime configuration.

## Trust boundaries

1. **MCP client → OEnd:** all client-supplied JSON-RPC messages, headers, origins, schemas and bearer tokens are untrusted.
2. **OEnd → OID:** the service binding is the authentication authority boundary. OEnd accepts only a dedicated MCP-token assertion for the exact resource.
3. **OEnd tool registry → product API:** tool arguments are untrusted; the owning API must make the final authorization decision.
4. **Public developer surface → private O Admin:** no implicit trust or shared tool registry is permitted.
5. **Development → production:** credentials, OAuth clients, grants, data and feature flags must be isolated.

## Threats and required controls

| Threat | Example | Required control and evidence |
|---|---|---|
| Spoofing | Caller presents an ordinary account JWT as an MCP token | Dedicated OID token verifier; token type, issuer, audience/resource, client, environment, expiry and revocation checks; negative tests |
| Token theft/replay | Leaked bearer token is reused | Short access-token lifetime; hashed token storage; refresh rotation and replay detection; immediate grant revocation; never log credentials |
| OAuth code interception | Authorization code is captured or injected | Authorization Code + PKCE S256; state validation; one-use short-lived codes; exact redirect URI matching |
| Confused deputy | A tool uses OEnd's service privileges for a caller lacking access | Re-authorize in the owning product API; derive principal from OID grant; no caller-supplied owner or tenant as authorization |
| Cross-tenant disclosure | User requests another company's report | Product-side tenant/company/branch checks; ownership tests with two unrelated tenants |
| Privilege escalation | A low-scope client invokes owner/admin tools | Fixed registry, per-tool scope checks, negative catalogue tests, separate private O Admin authorization |
| Injection / schema abuse | Oversized or unexpected arguments reach an internal API | Closed JSON Schema; reject additional properties; body, string and array bounds; no arbitrary SQL, URL, shell or path arguments |
| SSRF / arbitrary routing | Tool accepts a URL and fetches it with service credentials | No generic URL-fetch tool; fixed downstream service bindings and route allow-lists |
| Denial of service | One client floods tools or forces expensive downstream work | IP/client/user/tool quotas; request-size caps; timeouts; concurrency controls; 429/503 behavior |
| Tampering / audit evasion | Audit database failure is ignored | Fail closed when required audit writes fail; append-only/minimally privileged audit access; alert on insert failures |
| Information disclosure | Error or audit output exposes tokens, emails or records | Structured safe errors; payload/token exclusion from logs; field allow-lists; retention and access policy |
| Supply-chain compromise | Modified action or dependency reaches production | Pinned CI actions, dependency scanning, CodeQL, protected branch, reviewed changes and gated release |
| Unsafe rollout | Draft code is enabled or deployed without OID | Feature flag default false; no automatic production deploy; staged acceptance checklist and separate release approval |

## Abuse cases that must be tested

- Missing, malformed, expired, revoked, wrong-audience and wrong-environment access tokens.
- Valid token with insufficient scope; tool name not in registry; unexpected input property.
- Reuse of an authorization code; invalid PKCE verifier; redirect URI differs by one character.
- Refresh-token replay after rotation; user revokes consent while a client is active.
- Client disabled while access tokens remain unexpired.
- OID, D1 audit or rate-limit dependency unavailable.
- A user authorized for one Opoint tenant requests another tenant's resource.
- A malicious tool result contains HTML, control characters, oversized arrays or secret-like fields.
- A deployment workflow is triggered by a normal pull request and must skip every production deployment job.

## Residual risks and decisions

This review does not claim that OID OAuth, Developer App registration, tenant-scoped APIs, production alerts or a formal security approval workflow already exist. These are implementation gates, not assumptions. Dynamic client registration, sender-constrained access tokens, high-risk writes and private O Admin integration remain out of scope until separately reviewed.

Revisit this model whenever scopes, tools, token claims, service bindings, tenant APIs, data classifications or deployment permissions change.
