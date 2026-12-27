# Otya Client — Appwrite and Cloudflare integration

## Architecture and operating boundaries

OID remains the only customer identity authority. Resend delivers existing
OID email sign-in/recovery codes; EgoSMS delivers OID-controlled phone
verification codes once the approved sender, wallet and callback are verified.
Do not enable Appwrite's independent OTP/signup methods or Firebase Auth.
Cloudflare D1, R2, Workers and Queues retain business state and orchestration.
Appwrite is a replaceable advisory push/realtime provider, not an inbox,
financial ledger, identity authority or a new database/hosting service.
Direct FCM is the simpler default recommendation for a portable Otya deployment. Appwrite-managed FCM remains an optional adapter only if a verified requirement justifies its session/target lifecycle. The provider-neutral source port requires a single explicit mode (disabled by default), rejects dual enablement, and never falls back. Neither provider is wired to the live customer queue.
The previous legacy release-push path is separate and must not be silently
redirected to this client.

## Free-plan topology (verified 2026-12-27)

| Environment | Project ID | Endpoint |
| --- | --- | --- |
| Production | `6b30a85b0007421613d7` | `https://fra.cloud.appwrite.io/v1` |
| Staging | `otya-client-staging` | `https://fra.cloud.appwrite.io/v1` |

Both projects are in the same Free organization, OtyaHQ. Use the second free project
slot for isolation because named Appwrite environments require a paid plan.
Do not upgrade the plan. Share no users, keys or provider credentials.
The production project was renamed Otya Client — Production without changing
its ID. The FCM provider `otya-firebase-push` exists but is disabled in both; use only the FCM provider, with no separate staging experiment sender.
Independent email/password, email OTP, magic URL, phone, anonymous, invitations
and JWT login methods were disabled, and auxiliary session duration set to
15 minutes. No Appwrite database, function, site, bucket, SMS or email
provider was created. Do not create them merely to mirror existing services.
The project service switches for databases, tablesdb, storage, teams, functions,
sites, vcs, migrations, graphql and oauth2 are disabled in both projects.
Account, users and messaging remain enabled for the bridge; the console and
health/locale/avatar/advisor/proxy helpers remain available. OID owns business
roles, sessions and authorization; Appwrite is not an alternate OAuth server.
Use Appwrite's REST API only for this server integration.

## Infrastructure retirement boundaries

The live 27 December Cloudflare inventory is 9 Workers, 8 D1 databases,
5 R2 buckets, 4 KV namespaces, 4 queues and 2 workflows; there are no
Pages projects. Do not provision another database, worker, queue, or bucket
for Appwrite, Firebase, EgoSMS or Resend.

The two legacy D1 databases are backup-only migration candidates, not empty:
the legacy authentication DB has 85 audit records and zero users. The legacy
core DB has release metadata, delivery evidence (306 Resend events), and
migration history. Retire their OBackup bindings and recurring captures only
after a portable export, independent restore rehearsal, retention decision,
verified absence of all non-backup consumers and guarded release.
The apparently unbound shared-assets R2 bucket contains objects; the release
bucket also contains objects and is still bound to OEnd. Inventory public
links and direct clients before considering storage retirement. Do not delete
them just to reduce a resource count. Preserve separate staging, identity
and financial data boundaries and dead-letter queues.

## Bidirectional boundaries

- Cloudflare → Appwrite: `POST /v1/auth/appwrite/session` is a gated
  OID bridge. Supply the normal OID bearer access token and JSON containing
  only its currently valid refresh token. OID checks the signed identity,
  current verified account and live refresh ownership, then atomically
  rate-limits the caller. The bridge provisions a project-bound opaque ID
  derived from the immutable OID subject, without email, phone, password or
  name. It requests a 32-character custom token valid for 60 seconds. The
  client SDK can exchange that token ID/secret for an auxiliary Appwrite
  session. Never use the Appwrite token to authorize OID or Atlas APIs.
- Cloudflare → Appwrite messaging: `createCustomerAppwriteTransport` uses an
  authorized opted-in installation's explicit Appwrite target, with fixed
  generic content and stable per-event/per-target message ID. A provider
  accepted response is not handset delivery; handle uncertain outcomes by
  reconciliation, not extra sends. Not wired to the real queue until a
  durable authorized target registry and consent/revocation integration pass.
- Appwrite → Cloudflare: exact `POST /v1/webhooks/appwrite` maps to OID's
  internal listener. A per-project signing key authenticates the SHA-256
  delivery ID/timestamp/raw-body HMAC; stale, malformed, oversized or unsigned
  data is refused. The D1 primary-key deduplicates repeated delivery IDs and
  stores only opaque message IDs, provider status and recorded time.
  Headers not covered by the signature do not grant authorization. Evidence
  is never taken as payment, receipt ownership or successful customer read.
  The production webhook `otya-cloudflare-delivery` is installed with TLS
  verification and is disabled. Keep it disabled until migrations and live
  callback acceptance pass.

## Secret setup (no plaintext in GitHub)

In the selected Appwrite project's **API Keys**, create independent
least-privilege keys and copy directly into the corresponding Cloudflare
Secrets Store secret; use separate production and staging keys.

| Purpose | Appwrite scopes | Cloudflare secret name |
| --- | --- | --- |
| Staging temporary identity adapter | `users.read`, `users.write`, `tokens.write` | `OTYA_APPWRITE_STAGING_IDENTITY_KEY` |
| Production identity adapter | same | `OTYA_APPWRITE_PRODUCTION_IDENTITY_KEY` |
| Staging messaging adapter | `messages.write`, `messages.read` | `OTYA_APPWRITE_STAGING_MESSAGING_KEY` |
| Production messaging adapter | same | `OTYA_APPWRITE_PRODUCTION_MESSAGING_KEY` |

Bind the identity key only to the matching OID Worker as
`OTYA_APPWRITE_IDENTITY_KEY`, and the messaging key only to the dispatcher
when ready. Never add unresolved bindings or give clients an API key.
The account-level Cloudflare secret
`OTYA_APPWRITE_PRODUCTION_WEBHOOK_SECRET` was generated separately for the
disabled production callback and stored in the existing Secrets Store;
the production Wrangler config binds it as `OTYA_APPWRITE_WEBHOOK_SECRET`.
Do not use it for staging. Do not enable the production webhook yet.

Firebase: register and verify the dedicated signed Otya Client package,
then configure the dedicated FCM service-account JSON in Appwrite's
environment-specific disabled FCM provider. Do not also copy that credential
into Cloudflare if using Appwrite-managed delivery. In direct-FCM mode, skip this entire Appwrite workflow and use only the dedicated environment-specific Cloudflare credential. The mobile public
Firebase configuration is distinct from the private service-account key.
Do not reuse the legacy media Firebase project. No credentials or live
messages were created by this source branch.

## Release checklist

- [ ] Verify correct dedicated Firebase registration and signing, Appwrite
  key installation, scope enforcement, staging/prod separation, and quota.
- [ ] Add authenticated client token exchange and multiple-device session/
  target lifecycle, including refresh, expired/revoked OID session, logout and
  account deletion; test denial of alternate Appwrite login/signup.
- [ ] Run guarded staging with only synthetic OID accounts and distinct
  scoped staging credentials. Test Appwrite token exchange and session
  revocation. Validate real-device consent, registration rotation and
  foreground/background behavior, opt-out, reinstall and sign-out.
- [ ] Connect authoritative inbox event/target registry to the existing
  Cloudflare queue via one selected customer transport; durable source is
  always Otya. No financial or personal payload through push.
- [ ] Rehearse signed callback, malformed/stale/replayed payload, migration
  and rollback. Retain delivery IDs through the provider retry/redelivery
  period; review retention/cost before enabling.
- [ ] Verify EgoSMS sender, funded wallet, callback and one owner-approved
  transactional SMS; keep sending disabled otherwise. Verify Resend
  sending and webhook/OTP flow independently, and resolve account MFA/
  unused-access findings through the provider's approved workflow.
- [ ] Verify CI, deploy additive migration and guarded code, then separately
  activate only tested capabilities; no checkout or sign-in dependency on
  external Appwrite or Firebase availability.

Both bridge/webhook flags are false in production and staging source.
These changes implement the server contracts and provider configuration,
not completed end-to-end native-client delivery or live SMS activation.

## Unified receipt and identity contract

Atlas owns receipt issuance and its immutable customer ownership mapping.
OID owns the verified phone and email binding. The Otya customer app reads
`GET /v1/customer/receipts?after=<cursor>` from OEnd, which uses the same
versioned gateway and Atlas binding as the rest of the ecosystem. Atlas returns
`{receipts,nextCursor}`, using receipt-issued/voided status, recorded UGX
amounts, and issued timestamps; it never invents payment settlement status.
An unrecognized or foreign cursor is rejected. A receipt is never transferred
because an Appwrite target, Firebase token, or phone number has changed.

OID implements `GET /auth/client/onboarding/status` (own bearer only) and
`POST /internal/atlas/receipt-recipient` (Atlas service binding plus a
dedicated production-only token plus a current verified staff bearer).
The second endpoint is not publicly routed. Atlas authorizes the staff
member's branch and sale context before invoking it. OID uses its existing
identity and atomic rate-limit tables and returns only an opaque OID subject.
The verification proof must come from OID's existing possession challenge;
the currently trusted stored method is `egosms`. Replacing an SMS carrier
requires updating and testing that proof policy, not migrating identity data.

Production Secrets Store entry `OTYA_CLIENT_RECEIPT_SERVICE_TOKEN` is shared
only as a binding named `CLIENT_RECEIPT_SERVICE_TOKEN` on the two intended
workers. No client, Appwrite, database export, logs or staging environment gets
that secret. The portable policy uses injected authentication, quota, JSON and
identity-lookup ports rather than provider SDKs; Atlas receipt pagination uses
the same SQL through D1 or the local SQLite rehearsal adapter. Keep separate
secrets per environment, never copy production values into a portable archive.
The existing synthetic customer-record store in the old portable fixture is
not a production authority. Do not deploy a second receipt store.

Cutover remains fail-closed: OID's `OTYA_CLIENT_RECEIPT_IDENTITY_ENABLED`
and Atlas's `CLIENT_AUTOMATIC_RECEIPTS_ENABLED` and
`CLIENT_RECEIPT_HISTORY_ENABLED` are false. The implementation must be
tested on both exact branch heads with the current main bases, with verified
customer onboarding (public phone verification is not yet enabled), an actual
authorized test receipt and an independent restore before switching flags.
The receipt routing token currently also keys Atlas's phone-routing fingerprint;
design/test key rotation with existing idempotency records before rotating it.
Do not delete old databases, archives or provider credentials until the relevant
restore, dependency and cutover checks are green.

Run the synthetic cross-check from OEnd against the exact companion Atlas
checkout: `node scripts/rehearse-client-receipt-integration.mjs /path/to/Atlas`.
This runs the actual gateway and receipt policy against in-memory SQLite with
synthetic OID authentication. Full portable loopback host integration is still
gated; do not widen that host's allowlist or enable live business writes until
its private OID adapter, isolated runtime configuration and integration checks
are completed.

## Controlled customer enrollment and portable HTTP rehearsal

The customer app's receipt verification uses the exact OID routes
`POST /v1/auth/client/phone/request` and `POST /v1/auth/client/phone/verify`.
The older shared `/v1/auth/phone/*` paths remain retired; Atlas staff continue
using private membership-gated service paths. OID issues the same short-lived
HMAC OTP challenge and atomically binds a verified phone to the same account.
Public enrollment requires current verified email, valid bearer, and the live
matching refresh credential. The customer path reserves per-account quotas
and a global hourly/daily SMS budget before each provider attempt. Never query
phone occupancy before possession verification; the unique phone constraint
and recovery workflow prevent transfer of an existing binding. The SMS body
uses the Otya name without a staff-product label. Wrong codes do not trigger
session refresh; no automatic resend on an ambiguous provider response.

Production `OTYA_CLIENT_PHONE_VERIFICATION_ENABLED=false`,
`OTYA_CLIENT_PHONE_HOURLY_LIMIT=0` and `OTYA_CLIENT_PHONE_DAILY_LIMIT=0`.
Only after provider sender, wallet and authenticated callback acceptance,
set explicit affordable positive quotas (hard code ceilings: 60/hour,
500/day), then stage and verify. These ceilings are technical guardrails,
not the recommended budget. Keep actual SMS disabled until acceptance.

Run `node scripts/rehearse-client-receipt-http.mjs /path/to/exact/Atlas` on
Node 24 against the companion Atlas branch. It boots the real OID production
handler with isolated SQLite/KV, synthetic phone proofs and fresh random
test-only keys, and Atlas with its full canonical migration catalog.
The real Atlas sale atomically assigns a receipt after the private OID HTTP
lookup; the OEnd customer gateway then reads that same receipt through
Atlas's read-only HTTP host and current OID onboarding proof. No duplicate
customer receipt record store is created. Foreign cursors, other accounts,
unauthenticated access, writes via the read-only host, and the public
private-capability route are denied. Explicit synthetic flags and loopback
origins are mandatory; no live provider credentials or SMS requests exist
in this rehearsal. This is portability evidence, not authorization to run
a public multi-writer SQLite production service.
