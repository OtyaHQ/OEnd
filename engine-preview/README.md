# OEnd × Otya Engine preview canary

This is the first controlled integration pilot between an existing Otya ecosystem service and Otya Engine.

## Scope

- A separate Worker named `oend-engine-preview`.
- A private Cloudflare Service Binding named `OTYA_ENGINE` targets `otya-engine-edge-preview`.
- The only route is `GET /_internal/engine/status`.
- The endpoint requires a high-entropy bearer token and returns only runtime, version and the versioned application capability contract.
- The adapter verifies `GET /health`, `GET /version` and `GET /capabilities` through the private Service Binding. It rejects unknown Engine API versions and missing required capabilities.
- No OEnd production Worker, product route, database, queue, secret, DNS record or custom domain is changed.
- No OPoint ledger, Omy media data, OID identity data or O owner data is read or written.

This proves that OEnd can call the headless engine over a Cloudflare Service Binding and verify its application contract. It does **not** yet move business logic into Otya Engine.

## Prerequisites

1. Merge and deploy the Otya Engine preview Worker from the Otya repository's manual preview workflow. The expected Worker name is `otya-engine-edge-preview`.
2. Merge this preview adapter and its manual deployment workflow into OEnd `main`.
3. In OEnd GitHub Actions secrets, configure:
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_API_TOKEN_STAGING` with permission to deploy Workers in the Otya account
   - `OTYA_ENGINE_PREVIEW_TOKEN`, a randomly generated token of at least 32 characters (for example, 32 random bytes encoded as base64url)
4. From GitHub Actions on a phone, run **Deploy OEnd Otya Engine preview** on `main` and enter exactly `DEPLOY-OTYA-ENGINE-PREVIEW`.

The workflow checks that the upstream preview Worker exists, dry-runs the adapter, deploys only `oend-engine-preview`, stores the token as a Worker secret, and smoke-tests the protected endpoint.

## Endpoint

`GET https://oend-engine-preview.otyahq.workers.dev/_internal/engine/status`

Supply `Authorization: Bearer <OTYA_ENGINE_PREVIEW_TOKEN>`. The endpoint is intentionally not linked to a production hostname.

## Rollback

Delete only the `oend-engine-preview` Worker after the integration is no longer needed. Do not delete or alter `oend`, `opoint`, `omy`, `oid`, their databases, queues or custom domains as part of this pilot.

## Next integration gates

After this canary is deployed and verified, OEnd can adopt a versioned engine host contract for non-financial reusable operations. OPoint, Omy Play and O must then integrate through their existing product boundaries and staging workflows. Their authoritative data, identity, financial permissions and media-local guarantees stay with their current owners.
