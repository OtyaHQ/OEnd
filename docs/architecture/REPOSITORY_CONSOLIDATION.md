# Four-repository ecosystem (staged migration)
 
The source layout is changing; deployed product boundaries are not. The owner-approved goal is OEnd, Omy, OPoint and .github. The source snapshots for O, OHub and OWeb's tested BFF proposal are imported into OEnd. This is an additive review candidate, not a production cutover.

| Active repository after acceptance | Content |
| --- | --- |
| OEnd | API gateway, OID, private O worker and Android app (`apps/o`), Cloud Connector, existing corporate website, OWeb browser/BFF (`apps/oweb`), OHub docs (`docs/ohub`), backup/operations |
| Omy | Local-first media clients and media backend |
| OPoint | Business API, storage adapters and Android client; authoritative business backend for OWeb |
| .github | Organization profile, policy and shared workflow templates |

Preserve the current application IDs, endpoints, cloud resource names, databases, authorization boundaries and independently deployable workloads. OWeb remains an independently installed browser client, not a corporate website. Standalone Opoint customers must not acquire a dependency on OEnd/OID. Private owner tools remain private. Do not migrate provider, payment, Firebase or production credentials through Git.

## Cutover gates

1. Verify the imported snapshot and any explicitly documented consolidation-only patches with `python3 scripts/verify-repository-imports.py`. Source history is retained in the legacy repositories; this additive import is not a history rewrite.
2. Run parent repository checks and the relocated independent client/documentation workflows. Keep the original nested workflows as inert source evidence; only root GitHub Actions workflows execute.
3. Reconcile unmerged work and release artifacts. Run authenticated staging journeys, identity revocation, product authorization, rollback and recovery. Repoint source links, CI identities, release automation, package downloads and cloud workload trust to the verified new repositories. Do not alter mobile application IDs or customer hosts.
4. Keep legacy repositories available and read-only after successful cutover (archive rather than delete), subject to separate owner approval. No legacy repository is retired by this change.

## Google Cloud and Firebase

The owner has identified Google Cloud project `otya-hq` (project number `433947905280`). Its live ownership, bindings, billing, enabled services and the Firebase app matrix are still to be checked in console. Do not repoint existing Firebase apps based on this identifier alone.

Use a separate runtime identity for each product and environment. For external workloads or GitHub deployment workflows, use Google Workload Identity Federation when a trusted issuer and restricted claims can be established; grant resource-specific roles or narrowly scoped service-account impersonation. Bind GitHub trust to the exact organization/repository and reviewed environment or refs, and rotate the trust mapping only after testing the new source location. Avoid long-lived service account keys, project-wide Owner/Editor permissions and browser-side server credentials.

For the Otya Cloud Connector, keep public OAuth scopes and private owner operations separate. Google Cloud inventory, BigQuery, Storage, Cloud Run, Vertex AI and Firebase adapters require an explicit service/project allowlist, least-privilege runtime identities, audit evidence and separate approval for high-impact changes. Product requests use verified product identity, never caller-supplied app labels. A shared MCP connection does not grant access across Opoint and Omy data boundaries. Keep production MCP flags and unverified cloud operations disabled until an isolated authenticated acceptance test passes.

Reference: https://cloud.google.com/iam/docs/workload-identity-federation
