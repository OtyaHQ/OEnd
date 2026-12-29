# Otya internal operations MCP

## Purpose and boundary

This is a private OEnd capability for approved Otya owner operations. It is separate from the public MCP endpoint and its published tool catalogue.

- Public Otya Cloud Connector: `https://api.otya.site/mcp`, protected by OID resource-bound OAuth grants and scopes. Its current public registry is limited to a scoped, read-only identity status operation. It does not expose owner or provider-inventory tools.
- Internal MCP: `/internal/ai/mcp`, handled inside OEnd's existing `/internal/ai/*` backend route. It is reached by O through the existing Cloudflare service binding (`CORE`) and the existing `OTYA_AI_CORE_SERVICE_TOKEN` service identity.
- Owner surface: the existing private O console remains the user-facing owner surface. Its existing administrator/elevated-session boundary is not replaced by the MCP service token. The service token authenticates O as a backend service; it does not authenticate an end user.
- No new Worker, public host, external developer credential, OID login token, or second identity system is created.

The internal MCP is feature-gated by `MCP_INTERNAL_ENABLED = "false"`. The public connector remains gated by `OTYA_MCP_ENABLED = "false"`, and OID OAuth by `OTYA_MCP_OAUTH_ENABLED = "false"`. The two surfaces have separate registries and authentication boundaries; neither is deployed or enabled by this PR.

## Internal tools in this slice

| Tool | Provider operation | Returned data | Not returned / permitted |
| --- | --- | --- | --- |
| `otya_firebase_remote_config_summary` | Firebase Remote Config `GET .../remoteConfig` for `otya-client-prod` | Project ID, template version/update time, parameter names/count, condition/group counts, ETag presence | Parameter values, raw template, Firebase credentials, FCM tokens, users, writes/publish |
| `otya_google_cloud_project_summary` | Google Cloud Resource Manager v3 `projects.get` for `otya-hq` | Project number, display name, state and create time | Project/resource enumeration, IAM policies, service accounts, keys, logs, databases, buckets, API enablement, deployments, writes |
| `otya_cloudflare_workers_summary` | Cloudflare Workers List Workers `GET /accounts/{account_id}/workers/workers`, first page only | Worker names, created/deployed/updated timestamps, observability/logpush flags, result count and pagination metadata | Worker source, secrets, settings, logs, routes, bindings, deployments or configuration changes |
| `otya_github_repository_summary` | GitHub repository metadata and latest Actions workflow runs, for a fixed repository allowlist | Visibility, default branch, archived state, updated/pushed timestamps, five latest workflow run statuses and links | Source contents, workflow logs, artifacts, secrets, issues, PR writes, workflow dispatch, repository mutations |

Firebase and Google Cloud use distinct service-account identities and fixed project checks. Cloudflare uses its own API token and account ID. GitHub requires a single allowlisted repository name. No adapter accepts arbitrary API paths, URLs, resource IDs, repository owners or tool names from callers.

## Firebase configuration

Firebase Remote Config uses its own optional OEnd Worker secret:

```text
FIREBASE_REMOTE_CONFIG_SERVICE_ACCOUNT_JSON
```

It is deliberately separate from the dedicated Otya Client FCM sender credentials. The reader pins the verified production project `otya-client-prod` through the canonical source identity module shared by the direct FCM adapter and the internal MCP tool. The legacy `FIREBASE_PROJECT_ID` setting is not a reader target; the adapter rejects retired or mismatched project credentials, including an issuer that belongs to another project. Verify that Remote Config is actually configured and the dedicated reader has the required read-only permission before live acceptance. Do not reuse the FCM sender, provision a retired project, or create another Firebase project merely to match branding.

The adapter requests only the OAuth scope:

```text
https://www.googleapis.com/auth/firebase.remoteconfig
```

It uses a GET request and deliberately projects the response to metadata. It never serializes Firebase Remote Config parameter values into MCP results or logs.

For Remote Config read access, Google's predefined `roles/cloudconfig.viewer` includes `cloudconfig.configs.get` and does not include `cloudconfig.configs.update`; the Admin role includes update permission and is not needed. The Viewer role also includes project/client metadata reads, so a custom role can be considered if an even narrower permission set is required. See the official [Firebase Remote Config roles and permissions](https://cloud.google.com/iam/docs/roles-permissions/cloudconfig) and [Firebase IAM permissions](https://firebase.google.com/docs/projects/iam/permissions).

Do not grant Remote Config Admin, Editor or Owner to this reader identity. Do not reuse or broaden the FCM sender identity for this integration.

## Google Cloud configuration

Google Cloud uses a separate, optional OEnd Worker secret:

```text
GCP_OPERATIONS_SERVICE_ACCOUNT_JSON
```

The target project is configured as:

- Project ID: `otya-hq`
- Project number: `433947905280`

The adapter checks both configured project identifiers against the reviewed canonical identity before reading a credential. The tool requests the OAuth scope `https://www.googleapis.com/auth/cloudplatformprojects.readonly` and calls only Resource Manager v3 `projects.get`. That method requires `resourcemanager.projects.get`; no project listing or IAM API is called. Prefer a project-scoped custom role containing only `resourcemanager.projects.get`, rather than Project Editor, Owner, or a broad predefined role. See Google's [projects.get API reference](https://cloud.google.com/resource-manager/reference/rest/v3/projects/get).

The GitHub deployment workflow can copy `GCP_OPERATIONS_SERVICE_ACCOUNT_JSON` into a Wrangler secret only when that GitHub Actions secret is explicitly configured. It is not set by this PR, and no service account, key, IAM binding or Google Cloud project setting has been created or changed.

Google recommends avoiding user-managed service-account keys when possible. For a production cross-cloud workload, prefer Workload Identity Federation or another supported short-lived credential flow over a long-lived JSON private key. The current adapter accepts a service-account JSON secret as a compatibility starting point; treat that as a setup dependency requiring an owner/security review, not the preferred long-term credential model. See Google's [service-account best practices](https://cloud.google.com/iam/docs/best-practices-service-accounts), [service-account key best practices](https://cloud.google.com/iam/docs/best-practices-for-managing-service-account-keys), and [Workload Identity Federation guidance](https://cloud.google.com/iam/docs/best-practices-for-using-workload-identity-federation).

## Cloudflare Workers inventory

The Cloudflare adapter uses these separate settings:

- Runtime variable `CLOUDFLARE_ACCOUNT_ID`: the 32-character Otya Cloudflare account ID, pinned to the account that contains the live `otya-id-db` resource. The separate read-only API token remains optional; without it, the tool reports `setup_required`.
- Worker secret `CLOUDFLARE_READONLY_API_TOKEN`: a dedicated account-scoped API token. Grant only **Workers Metadata Read-Only** (or a reviewed narrower supported permission) for the Otya account. Do not reuse the GitHub Actions deployment token, Global API Key, Workers Scripts Write, Workers Admin or account-wide administrator credentials.
- Endpoint: `GET /accounts/{account_id}/workers/workers?page=1&per_page=50&order_by=name&order=asc`. The adapter uses the current Workers List API, projects only limited metadata and marks results as truncated when additional pages exist. It does not follow up to inspect Worker scripts or settings.

See Cloudflare's [List Workers API](https://developers.cloudflare.com/api/workers/methods/list/), including its read-only metadata permission and pagination contract.

## GitHub repository and CI summary

The GitHub adapter uses a separate Worker secret:

```text
GITHUB_READONLY_TOKEN
```

Use a GitHub App installation token or fine-grained personal access token restricted to the approved Otya repositories only. Grant **Metadata: Read** and **Actions: Read**. The current fixed allowlist is:

- `OtyaHQ/OEnd`
- `OtyaHQ/Atlas-Otya`
- `OtyaHQ/.github`

The owner console and internal MCP use one shared allowlist. The previous O, Omy, OPoint, OHub and OWeb repositories are legacy names, not separately approved inventory targets.

The adapter calls only repository metadata and `GET /actions/runs?per_page=5`. It does not retrieve source code, workflow logs, artifacts, commit content, secrets or deployment credentials. Requests for repositories outside the allowlist are rejected before any GitHub call. Do not grant Contents Write, Actions Write, Administration, Secrets, Environments or Deployments permissions.

See GitHub's [fine-grained token permission matrix](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens) and [workflow runs API](https://docs.github.com/en/rest/actions/workflow-runs).

The deployment workflow can copy these two optional values into their own Worker secrets only when the corresponding GitHub Actions repository secrets are deliberately configured. The GitHub read-only secret was absent from the live OEnd settings on 26 December 2026; the Cloudflare read-only token binding was present in Secret Store. No token values were inspected. The Cloudflare account ID is configured as a non-secret runtime variable; on 26 December 2026 the read-only token's Secret Store binding was present. A configured binding does not establish successful provider authentication.

## O owner-console integration

The private O console uses its existing authenticated owner route and the O-to-OEnd Cloudflare Service Binding client. Its fixed tool router exposes:

- Firebase Remote Config metadata.
- Google Cloud project metadata.
- Cloudflare Worker inventory.
- GitHub repository and latest Actions-run summaries for the three allowlisted repositories.

The owner-console client repeats the repository/argument allowlist before making the service-binding request. The internal OEnd service-token check is not a substitute for the owner login/MFA check: both boundaries remain required. The O console does not receive provider credentials and cannot use these read tools to request source code, logs, artifacts, arbitrary API paths or writes.

## Security controls

- The route remains behind the existing OEnd internal AI service-token check. Invalid or absent service identity returns 401.
- The OEnd internal MCP flag is checked server-side and defaults to disabled.
- The handler fails closed if the existing OEnd rate limiter is missing, unavailable or denies a request.
- Requests are capped at 32 KiB using bounded streaming reads.
- The handler checks JSON-RPC shape, MCP version/capability metadata, and `Mcp-Method` / `Mcp-Name` header equality.
- Tool names and schemas are a fixed allowlist; no caller-provided project ID, path, URL, SQL, IAM role or arbitrary API request is accepted.
- Provider responses are size-bounded and reduced to explicit metadata fields. Credentials and access tokens are never placed in tool results or normal logs.
- Unknown tools and unexpected arguments fail closed.
- No write, deploy, IAM, secret-management, database, billing, or user-admin operation is present in the internal registry. Cloudflare and GitHub credentials are isolated read-only secrets and never inherit the existing deployment credentials.

## Enablement checklist — not performed

1. Create or identify a dedicated Firebase Remote Config reader identity for `otya-client-prod`. Grant `roles/cloudconfig.viewer` at the Firebase project level, or a reviewed custom role containing only `cloudconfig.configs.get`. Keep this identity separate from the FCM sender service account; do not grant Remote Config Admin, Editor or Owner.
2. For Google Cloud, create or identify a dedicated operations identity scoped only to project `otya-hq`. Grant only `resourcemanager.projects.get` at project scope. Prefer Workload Identity Federation/short-lived impersonation rather than generating a user-managed key.
3. If JSON credentials are still required for an approved test, store the Firebase reader credential only as GitHub Actions secret `FIREBASE_REMOTE_CONFIG_SERVICE_ACCOUNT_JSON` and the GCP credential only as `GCP_OPERATIONS_SERVICE_ACCOUNT_JSON`. Never commit either value, paste it in chat, put it in `[vars]`, or place it in O's configuration.
4. Configure Cloudflare only with a verified 32-character account ID and a dedicated API token with Workers Metadata Read-Only; store the token as `CLOUDFLARE_READONLY_API_TOKEN`, not as `CLOUDFLARE_API_TOKEN`.
5. Configure GitHub only with a token restricted to the allowlisted repositories with Metadata Read and Actions Read; store it as `GITHUB_READONLY_TOKEN`, not as a deployment or workflow-write token.
6. Run OEnd and O worker CI/security checks, then perform an isolated development test with `MCP_INTERNAL_ENABLED = "true"` only in the development environment.
7. Verify O can call the four named tools, verify wrong service tokens and unapproved repository names fail, and verify no credentials, Firebase values, source code, workflow logs or secrets appear in results/logs.
8. Keep both production MCP flags off until the separate deployment and security review is approved.

No production deployment, secret creation, credential upload, IAM change, API enablement or production feature-flag change is part of this implementation.

### Repository consolidation and project identity

The fixed read-only allowlist contains `OtyaHQ/OEnd`, `OtyaHQ/Atlas-Otya`, and `OtyaHQ/.github`. Retired repository names are not valid inputs; O, Otya ID and OBackup use the consolidated OEnd source repository. The Google Cloud adapter requests the narrower Resource Manager project read-only OAuth scope, validates project number configuration before acquiring credentials, and only reports connected when Resource Manager returns both the exact resource name and project ID. Both Google credential readers accept the existing Secret Store binding interface. Token exchanges are size-bounded and redirects are rejected. This does not provision a service identity or enable any cloud API.
