# Cloud identity verification and repository retirement

The consolidated applications are in OEnd: O owner app (`apps/o`), OWeb (`apps/oweb`), OHub (`docs/ohub`). Omy and OPoint retain their separate product backends. The original imported documents are historical snapshots; this cutover document is authoritative for source location. Archive rather than delete the legacy repositories, but only after the gates below.

## Cloud identity preflight

From an authorized Cloud Shell with a read-only Google identity that can read only the active Otya HQ and dedicated Otya Client projects, check out the reviewed OEnd main commit and run:

```sh
python3 scripts/verify_cloud_integration.py
```

It uses the existing gcloud session, requests only exact project and Android app records using GET and refuses redirects, wrong IDs and inactive registrations. It never prints access tokens, credential documents, raw responses, SHA certificate fingerprints or Firebase configuration. Its offline tests run in CI; a live run is a separate release gate. The production Otya Client project is `otya-client-prod` (project number `183017965338`, Android app ID `1:183017965338:android:6eff43f5a283c440138ea3`, package `com.otya.client`). The default preflight checks precisely HQ and this client; no Appwrite or retired product credentials are required. For a separately authorized local retirement inventory, use `python3 scripts/verify_cloud_integration.py --include-legacy` with the operator’s reviewed read-only access; CI rejects this option. Verify signing certificates, staging registration, actual App Check registrations and OAuth audience separately. Do not migrate app IDs or reuse one product's credentials for another product.

For CI, set up a dedicated read-only Workload Identity Federation provider scoped to the immutable OtyaHQ owner ID, immutable repository ID, and reviewed main ref or a protected GitHub environment. Limit the service account to the exact project/app metadata permissions required; use separate identities for runtime access and deployment. Never grant Owner or Editor or copy credentials into Git. CI federation is not automatically a Cloudflare runtime credential; configure separate trusted runtime federation and verify token exchange from that environment before enabling MCP. Public MCP and private operational MCP remain disabled until acceptance.

References:
- [Google Cloud workload identity federation for deployment pipelines](https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines)
- [Firebase project identity API](https://firebase.google.com/docs/reference/firebase-management/rest/v1beta1/projects/get)
- [Firebase Android app identity API](https://firebase.google.com/docs/reference/firebase-management/rest/v1beta1/projects.androidApps/get)

## Retirement checklist

| Legacy repository | Replacement | Required acceptance before archive |
| --- | --- | --- |
| OHub | `docs/ohub` + root public smoke workflow | Live checks pass on OEnd main, confirm site/docs publishing source, update public security policy URL in deployed OEnd, preserve tags/releases/issues |
| OWeb | `apps/oweb` and root verification | Verify staging deployment, authenticated OID session and OPoint read-only data/revocation; reconcile original PR #5 and preserve release history |
| O | `apps/o` and root owner client CI | Verify private signed-release distribution outside public repository artifacts; transfer signing authority by approved secret management, verify update signature and rollback, check owner authentication on real device |

The root OEnd repository is public. **Do not transfer owner signing material or upload signed owner APKs into public repository artifacts.** Use restricted build/distribution infrastructure (for example a protected private release runner with access-controlled storage). Keep the old release process until a safe replacement has been proven. Do not retire any source linked by a live cloud deployment, Google identity trust, pages/release configuration or package feed until the replacement is verified.

Keep existing hostnames, app IDs, data stores, and staging/production boundaries. No archival operation implies deleting a deployed Worker, database, Firebase project or cloud service.

### GitHub federated preflight

The manual OEnd workflow `cloud-identity-preflight.yml` can run after an authorized cloud administrator creates a dedicated read-only identity. It cannot create the pool, change IAM, enable Firebase, or deploy. Use the project number `433947905280` for the identity pool in the Otya HQ project, and the dedicated service account `otya-ci-identity-reader@otya-hq.iam.gserviceaccount.com`. Create a GitHub OIDC provider whose attribute condition requires repository owner ID `355338870`, repository ID `1305819402`, the exact main ref, and the subject or environment for `cloud-identity-readonly`. Restrict the impersonation binding to the intended repository principal and condition; grant only project metadata reads on Otya HQ and Firebase project/app metadata reads on the dedicated Otya Client project. Do not grant this CI identity access to historical product projects merely for inventory. Use a protected environment with manual review if available.

In the GitHub environment `cloud-identity-readonly`, configure non-secret variables `GCP_IDENTITY_READONLY_PROVIDER` (full provider resource name) and `GCP_IDENTITY_READONLY_SERVICE_ACCOUNT` (exact dedicated email). The manually triggered workflow takes `VERIFY-READONLY`, requests a 10-minute OAuth read-only token, and only prints the count of verified projects. Never store a JSON key or use a deployment/admin account. CI success verifies metadata access only; the separately isolated Cloudflare runtime must have its own verified identity.
