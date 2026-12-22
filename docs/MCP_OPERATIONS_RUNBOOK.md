# Otya Cloud Connector — operations and release runbook

**Status:** operational procedure for development and future controlled releases  
**Current state (22 December 2026):** source and regression tests are present on main; platform Workers are deployed, but both MCP transports and the OID OAuth issuer remain disabled. No independent live MCP client acceptance has been completed.

## 1. Service ownership

- OEnd owns the public MCP route, protocol behavior, fixed tool registry and request correlation.
- OID owns authentication, app registrations, consent, token issuance, token verification and revocation.
- Each product service owns its API contract, business authorization and source data.
- OHub publishes public integration documentation only after an endpoint is tested and approved.
- O Admin remains a separate private control plane.

Do not use this connector as a substitute for product-service administrative consoles.

## 2. Deployment states

Track these states separately in release notes and incident communications:

1. **Source:** implementation exists in a branch.
2. **CI:** tests and static/security checks pass for a specific commit.
3. **Development:** migrations, credentials, endpoint and OAuth client are configured in the isolated development environment.
4. **Production-ready:** security, privacy, operational and rollback acceptance criteria have evidence.
5. **Production-live:** a separately authorized release has deployed and passed post-deploy verification.

A green CI check is not evidence of a live endpoint. A configured client is not evidence of production authorization.

## 3. Pre-release checklist

- Confirm the exact commit, base branch, reviewed diff and all required CI results.
- Confirm OID issuer/resource/token validation, app status, scopes, revocation and consent are enabled for the target environment.
- Confirm development and production registrations, secrets, D1 databases and flags are separated.
- Apply migrations only to the intended environment and verify migration integrity.
- Run protocol, discovery, OAuth/PKCE, negative authorization, scope, cross-tenant, rate-limit, body-limit and audit-failure tests.
- Verify structured logs contain correlation IDs and operational metadata only; inspect samples for accidental token or payload logging.
- Verify dashboard and alert coverage for 5xx, 401/403, 429, OID latency/errors, audit persistence failures and unusual per-client volume.
- Exercise the feature-flag disable and rollback path.
- Obtain the product-owner and security approvals required for the tools and risk tiers being released.

## 4. Monitoring signals

Use existing Otya observability and add MCP-specific dimensions where supported:
- Request count, latency and outcome by environment, method, tool and client.
- OID token-verification availability and latency.
- Unauthorized, insufficient-scope, origin-rejected and rate-limited requests.
- D1 audit-write failures and migration/schema errors.
- Per-client quota usage and abnormal request patterns.
- Downstream API timeouts and dependency failures.

Never attach bearer tokens, authorization codes, refresh tokens, PKCE values, raw arguments or returned records to logs, traces, analytics or alert payloads.

## 5. Incident response

**Suspected client credential or token compromise**
1. Disable the affected client or grant in OID.
2. Revoke refresh-token families and invalidate active access tokens through the OID revocation path.
3. Disable the MCP feature flag if the scope or impact is uncertain.
4. Preserve minimized audit records and correlate by request ID, client ID and time window.
5. Rotate confidential-client credentials using the approved secret manager; do not paste secrets into issues or chat.
6. Re-enable only after ownership, scope and token state are verified.

**Unexpected data exposure or cross-tenant access**
1. Disable the affected tool or the entire connector.
2. Revoke affected grants and block the implicated client.
3. Notify the owning product service/security owner through the established incident process.
4. Identify affected requests from minimized audit metadata; do not export unrelated user data.
5. Fix the authorization boundary in the owning API, add a regression test and complete a security review before re-enabling.

**OID, audit store or rate limiter unavailable**
- Fail closed for protected tool calls. Do not fall back to ordinary account JWTs or bypass audit/limit checks.
- Keep the feature disabled until dependency health and failure-mode tests pass.

## 6. Disable and rollback

The immediate kill switch is `OTYA_MCP_ENABLED=false` in the active environment configuration. Disable the feature before making broad tool-registry or authorization changes. Revert the last MCP-specific release if configuration alone cannot restore the prior behavior.

Do not delete audit tables during rollback. Do not roll back a database migration that contains audit history without an explicit data-retention and recovery plan. Never remove unrelated OID account or session controls as part of an MCP rollback.

## 7. Post-release verification

From an approved client, verify OAuth discovery, protected-resource metadata, token acquisition, tool listing, one read-only tool call, audit correlation, quota enforcement and revocation. Also verify unauthenticated, expired, wrong-resource and insufficient-scope calls fail. Confirm the public documentation reflects the deployed protocol and tool catalogue exactly.

Record the commit, environment, migration version, feature flag, verification results and approvers. Report source, CI, development and production status independently.

## Transport and activation readiness

The public OEnd MCP handler, private OEnd MCP handler and O's private client
share bounded, strict UTF-8 stream decoding. Public MCP applies its IP quota
before parsing, keeps the 64 KiB request cap and limits OID metadata/assertions
to 16 KiB. Private MCP keeps the 32 KiB request cap; the O client accepts at
most 128 KiB of response bytes and requires the request's exact JSON-RPC ID
and a complete non-error result. Rejected method/tool names are not persisted
as arbitrary audit text. O and OEnd share one fixed private tool/repository
argument policy. These changes do not add a public or private tool.

On 21 December 2026, a read-only production inspection found the OEnd MCP
audit table and the six OID MCP OAuth tables present. OEnd's public and
internal MCP flags and OID's OAuth flag were false. O-to-OEnd service binding
and dedicated service-identity secret references existed. At that point the dedicated provider credential bindings were not present.

A subsequent read-only inspection on 22 December, after the six-service
release ([workflow 51041752832](https://github.com/OtyaHQ/OEnd/actions/runs/51041752832)),
confirmed all six Workers at 100% traffic and the following deployed flag
and provider-binding state:

| Boundary | Observed state |
| --- | --- |
| OEnd `MCP_INTERNAL_ENABLED` | `false` |
| OEnd `OTYA_MCP_ENABLED` | `false` |
| OID `OTYA_MCP_OAUTH_ENABLED` | `false` |
| Cloudflare dedicated read-only API token | Secrets Store reference present; validity/scope not proven |
| GitHub dedicated read-only token | Binding missing |
| Google Cloud operations service account | Binding missing |
| Firebase Remote Config service account | Binding missing |

A binding reference is not proof that a secret is valid or scoped correctly.
The current OID MCP registration, token issuance and token verification paths
explicitly constrain the environment to `development`. Do not treat the
existing development rehearsal as a production OAuth implementation or
turn on production OAuth by changing a flag alone. Establish and verify the
isolated development endpoint before considering a separately approved
production rollout. Do not use the production D1 database for rehearsal.

Keep the public/OID flags disabled pending an isolated development OAuth
flow (discovery, authorization, consent, token/resource/scope, refresh replay
and revocation), audit/rate-limit checks, and an authorized release. Keep
internal MCP disabled pending provisioning of independently approved,
least-privilege provider credentials and isolated verification of each
existing read-only tool. Do not substitute a deployment token, elevate
permissions, expose the private endpoint publicly, or enable all MCP flags
together simply to make an availability check green.

The development OAuth rehearsal uses an isolated SQLite database with the
actual additive OID migration, actual JWT signing/verification and the OEnd
public handler. It checks exact registered redirects, PKCE S256, scoped
resource-bound digested tokens, code replay, refresh token-family replay,
grant revocation, stale sessions, cross-account grant isolation, input-size
limits, and pinned HTTPS client metadata. This is local regression evidence,
not a live third-party client or production OAuth certification. SQL literals
use standard single quotes and async OID failures are contained by its existing
error boundary. HTTPS metadata-client identifiers use stable hashed quota keys.
