# Integrated Otya recovery candidate

The consolidation candidate combines OEnd #554–558, Atlas-Otya #248–251 (251 follows 250), and .github #9–11. Original drafts are preserved for audit and review. Only these reviewed changes are included; older product drafts are NOT silently overwritten or deemed merged. Use matching reviewed candidate checkouts.

## Independent local identity and backend

Node 24 is sufficient for the tested OID and Atlas HTTP recovery slice. No external npm runtime package, cloud account or internet connection is needed for these tests; a Node runtime must already be installed.

```sh
bash scripts/rehearse-portable-ecosystem.sh /absolute/path/to/reviewed/Atlas-Otya
```

The runner creates temporary synthetic databases with repository schema and real code. The OID test uses the same JWT crypto helpers as the production implementation, a private test key and read-only identity DB; refuses normal account IDs; cannot issue credentials, perform login, MFA, password reset or refresh. Atlas resolves authorization through actual private HTTP verification, not a mock in the cross-repository test. Deleted synthetic accounts are denied, and an identity outage returns 503. Both hosts bind only IPv4 loopback. Do not expose either host or copy live data or keys into the rehearsal.

The identity-only test runs in CI. The integrated test must run with a reviewed Atlas checkout explicitly and fails on a missing/bad checkout when invoked through the shell runner. No automation attempts private cross-repository downloads or requires additional GitHub credentials.

## Integration order and exclusions

| Area | Included drafts | Outstanding release decisions |
| --- | --- | --- |
| OEnd | #554, #555, #556, #557, #558 | #545, #546, #550, #516 have overlapping or older-base changes; reconcile gateway, footer, deployment workflows and account/receipt changes on the candidate with full tests. |
| Atlas | #248, #249, #250, #251 | #243, #244, #246, #247 overlap workflow, migration, Flutter client, README and receipt code. In particular #247 proposes deleting installed-client source; confirm replacement browser and installed-user retirement before deletion. Do not enable live provider execution. |
| Organization | #9, #10, #11 | Confirm review gates and ownership. |

Do not merge the original draft branches and the consolidation branch indiscriminately: they contain overlapping changes. Review the consolidated diffs and close superseded drafts only after accepted integration. No original branches or application code were deleted by this consolidation.

## Still required for a fully independent production ecosystem

- Full OID identity, MFA, session refresh/revocation and secure key migration, with runtime-neutral database and rate-limit adapters. The read-only synthetic verifier is not production authentication.
- Portable gateway, customer UI, Atlas browser sessions, O operations, private object storage and durable job service. Test against real contract implementations rather than replacing financial state with mocks.
- Build and cache container images and package artifacts; run offline rebuild on a separate Linux host. No container build is claimed here.
- Confirm MTN/Airtel provider contracts, real connectivity, settlement and unique transaction/idempotency semantics. Activate only after separate authorization.
- Prove data backup and restore with encrypted copies in separate failure domains and signed release evidence; define RPO/RTO, single-writer fencing, failback and secret custody.
- Run complete CI (including Flutter and all migration/financial invariants) against the candidate; no unattended deploy or production migration.
