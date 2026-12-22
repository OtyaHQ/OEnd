# Production acceptance gates — 2026-12-22

This is an internal operational verification record, not a release approval. A passing
pull-request suite verifies code, not external credentials, delivery or deployment.

## Verified without changing deployed resources

- Core production D1: all 13 repository migration names present.
- OID production D1: all 7 repository migration names present, including the account
  email OTP challenge migration. OID staging lacks the MCP OAuth and account-email
  OTP migrations; resolve staging drift through the approved migration procedure.
- O AI, OPoint and OMy use their own schema ledgers. O AI has 2 ledger entries,
  OPoint 15 and OMy 1. Core's Wrangler ledger verifier must not be applied to
  these custom ledgers without an explicit inventory and checksum comparison.
- OPoint has one existing company and one staff membership; no sales or product
  rows observed. Preserve membership and financial/history records.
- OMy's production release table has no release records. Do not present an APK
  as available before an approved signed release exists.
- OID SMS delivery receipt table and OID email webhook table had zero rows at
  inspection. Core has email webhook records; provider acceptance or delivery is
  not proof that the OID flow works end to end.
- Firebase App Distribution credential was absent in the inspected Core binding
  inventory. Firebase App Check was in monitor mode. Do not enforce until
  supported app versions and rejection rates have been verified.

## Before enabling production delivery

1. Verify OID staging schema and session boundaries; test email and SMS with a
   controlled recipient. Verify a single challenge, resend cooldown, expiry,
   delivery/receipt correlation, verification, replay rejection and no unexpected
   owner/authorizer prompt. Do not change provider flags solely to make a check green.
2. Verify the actual Google Cloud/Firebase project and provision scoped credentials
   out of band; never paste private keys in issue text, logs or chat. Prefer the
   dedicated `FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON` secret with only
   necessary App Distribution permissions; the old FCM credential remains a
   compatibility fallback when the dedicated binding is absent. Test upload,
   polling, release-note acceptance and distribution acceptance independently.
3. Validate Quickteller sandbox merchant configuration and callback authenticity,
   idempotency and reconciliation before requesting production activation. Do not
   execute real financial transactions as readiness probes.
4. Build a signed release from a reviewed candidate; verify package identity,
   signer continuity, version code, digest, immutable download links, and upgrade
   path on a controlled device. Review public OMy Play separately from private
   company applications. Verify the official website and approved email delivery.
5. Run the production operations readiness workflow (read-only), verify recovery
   primitives, record approval and review rollout/rollback plans. A live
   operations check must never automatically apply migrations or restore a DB.
6. Run authenticated staged mobile/browser smoke tests for the owner and staff,
   keyboard navigation, screen-reader labels, low-bandwidth/error states, and
   O AI permission and failure handling. Confirm no infrastructure vendor names
   in normal user-facing messages.

Owner handover, production schema changes, payment activation, public APK
publication and sending tester invitations are separate approval points.
