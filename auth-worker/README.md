# OID — Cloudflare Worker

Shared identity and account-security service for **OID**. It powers registration, email/password and passwordless email-code sign-in, Google sign-in, email verification, password recovery, authenticator-based two-step verification, sessions, consent and account controls. Telegram is not an identity, account-linking, phone-verification or OTP provider.

## Architecture

OID owns identity and security. It does not own the user's local music, video or file library.

- Local Omy Play playback must work without signing in.
- Local media scanning must not depend on the auth service.
- Account features can use the stable OTYA `user_id` from the JWT `sub` claim.
- Backup, sync and connected features may require an account.
- Opoint-only phone verification is a product-scoped workflow; it is not part of Omy Play or shared Otya Account sign-in.
- The auth design stays reusable internally, but the public product is simply OTYA.

## Setup

### Core resources

Create/bind the existing production D1 database and AUTH_KV namespace, then apply `schema.sql` for a new environment. Production deployments use the IDs in `wrangler.toml`.

### Required secrets

```sh
wrangler secret put AUTH_JWT_SECRET
wrangler secret put RESEND_API_KEY
```

Google identity uses the configured `GOOGLE_CLIENT_ID` variable. Sensitive values must remain server-side.

### Authenticator security

Otya owner and account step-up verification use an authenticator app (TOTP) and single-use recovery codes. The TOTP encryption key is stored in Cloudflare Secrets Store and bound to the OID Worker as `ACCOUNT_ENCRYPTION_KEY`. Do not store this key in GitHub or rotate it without first migrating encrypted TOTP records.

Telegram is not an authentication or account-linking provider. The Telegram bot is reserved for announcements, release posts and event notifications.

### Telegram notifications only

Telegram is limited to public announcements, product release posts and event notifications. It is not an identity or OTP provider. Legacy Telegram authentication endpoints return HTTP 410. Keep the bot token and webhook secret only on OEnd.

## Email provider

OID uses **Resend** for verification, password reset, welcome and security email.

### Private Opoint staff invitations

The Auth Worker owns the private `POST /internal/notifications/opoint/staff-invitation` service-binding route. It sends invitation messages on behalf of Opoint using the existing Resend account; Opoint does not receive a Resend API key. The route rejects requests without both the expected `x-otya-service: opoint` marker and a high-entropy shared service secret. The former private `/internal/notifications/retired-internal-path` path remains as a transition alias for the retired Cloudflare API only and is not a public API. New callers must use the Opoint path.

Invitation role values use Opoint's canonical membership roles: `ADMIN`, `MANAGER`, `CASHIER`, `AGENT`, `ACCOUNTANT` and `AUDITOR`; `OWNER` is deliberately not an assignable invitation role and ownership changes require a separate controlled process. `ATTENDANT`, `MANAGING_DIRECTOR` and `CHAIRMAN` remain temporarily accepted only for the retired legacy caller and are not part of the canonical role model. To enable this integration after an approved isolated Opoint deployment, generate a unique high-entropy value and set the exact same value as a Worker secret in both Opoint and OID:

```sh
wrangler secret put OPOINT_INVITE_SERVICE_TOKEN
```

Do not use a Wrangler `[vars]` value, GitHub source file, app bundle, or browser storage for this secret. The invitation code is one-time, short-lived and stored only as a digest by Opoint. Do not configure this secret or enable invitation delivery on production during the development freeze. The internal route is not a public API and must not be attached to a public route or workers.dev hostname.

## API

All endpoints return `{ error: string }` on failure.

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/register` | None | Email + password signup |
| POST | `/auth/login` | None | Email + password login |
| POST | `/auth/login/otp/request` | None | Request an inbox-bound sign-in code; response does not disclose whether the account exists |
| POST | `/auth/login/otp/verify` | One-time email code | Consume the short-lived code once and issue a standard Otya session; existing two-step verification still applies |
| POST | `/auth/refresh` | Refresh token | Issue a new access token |
| POST | `/auth/logout` | Refresh token | Revoke refresh token |
| POST | `/auth/google` | Google token | Google login/signup |
| POST | `/auth/forgot-password` | None | Send password-reset OTP |
| POST | `/auth/reset-password` | OTP | Reset password and revoke refresh sessions |
| POST | `/auth/send-verification` | Bearer JWT | Send email verification OTP |
| POST | `/auth/verify-email` | Bearer JWT | Verify email |
| GET | `/auth/account` | Bearer JWT | Account profile and linked identities |
| PATCH | `/auth/account` | Bearer JWT | Update optional profile fields |
| POST | `/auth/phone/request` | Retired public route | Returns 404; phone SMS is Opoint-only |
| POST | `/auth/phone/verify` | Retired public route | Returns 404; phone SMS is Opoint-only |
| POST | `/auth/delete-account` | Bearer JWT | Delete account and revoke tokens |
| GET | `/auth/verify` | Bearer JWT | Validate JWT |
| GET | `/auth/consent` | Bearer JWT | Read account consent and history |
| PATCH | `/auth/consent` | Bearer JWT | Update current policy and marketing consent |
| GET | `/auth/me` | Bearer JWT | Legacy/basic account response |
| PATCH | `/auth/me` | Bearer JWT | Legacy/basic profile update |
| POST | `/auth/backup` | Bearer JWT | Write Google Drive backup |
| GET | `/auth/backup` | Bearer JWT | Read Google Drive backup |
| DELETE | `/auth/backup` | Bearer JWT | Delete Google Drive backup |

## Account information

Signup stays small: email, authentication credential, optional name and legal consent. Users can later add profile photo, recovery email, country/region, locale and timezone. Phone SMS verification is product-scoped to Opoint and is not a shared Otya Account sign-in or recovery method.

Do not collect date of birth, gender, physical address, national ID/passport data or precise location unless Otya has a clear future need and matching privacy controls.

## Token and OTP contract

- **Access token:** HS256 JWT, 15-minute TTL. Payload: `{ sub, email, iat, exp }`.
- **Refresh token:** random token stored in KV with a 30-day TTL.
- **Email verification/password-reset OTP:** exactly **5 characters** matching `^[A-Z][0-9]{4}$`, expires after 10 minutes, and is single-use.
- **Passwordless email sign-in OTP:** exactly **5 characters**, expires after 10 minutes, and is single-use. Only a purpose-bound HMAC digest is stored in OID D1; plaintext codes are sent through the existing Resend adapter and never persisted. New requests supersede the previous code. Sends and verification attempts are rate-limited by hashed email and IP identifiers. Successful email-code sign-in still passes the existing Otya two-step verification and session-registration gates.
- The new sign-in endpoints are separately schema-gated. Existing password, registration and Google sign-in remain available if the additive OTP migration has not yet been applied.

## Private staging and release gates

Use `wrangler.staging.toml` only for `oid-staging`, with its isolated D1 and KV. Do not bind production credentials, public routes, or provider services. The staging Worker accepts only gated health, consent and token-verification requests; the one-shot synthetic smoke check requires a short-lived staging KV marker and a temporary schedule. Disable the schedule after obtaining evidence. Never apply generic migrations to production based on this rehearsal. Production schema changes require a verified recovery point and explicit release review.

## Branding

The internal identity service is **OID** (Otya ID for user-facing account language). The account is a supporting part of Otya, not a separate product. Otya is the public product brand. For provider accounts still contracted in an individual's name, the verified account holder remains the legal account identity until incorporation and formal provider approval.

## Shared OID SMS phone verification (EgoSMS)

OID is the single verification authority for all Otya products. Atlas retains its membership-gated private service-binding route. The new account-level endpoints are `POST /v1/auth/account/phone/request` with `{ "phone_number": "+2567XXXXXXXX" }` and `POST /v1/auth/account/phone/verify` with `{ "otp": "A1234" }`. Both require an OID bearer token and a verified account; both use the same challenge, shared quotas and one-time consumption as Atlas. The request accepts Uganda local, 256 and +256 phone formats and stores E.164. Enable `OID_SHARED_PHONE_VERIFICATION_ENABLED` only after the live EgoSMS rollout gates pass. EgoSMS is transport only. Phone-based sign-in and recovery remain out of scope until separately secured.

### Live API

Production uses the live Comms endpoint only:

```text
POST https://comms.egosms.co/api/v1/json/
```

The API body uses `method: "SendSms"`, with `userdata.username`, `userdata.password`, and one or more `msgdata` records. Uganda destination numbers are sent as `2567XXXXXXXX` (without `+` or `00`). A blank Otya sender ID omits `senderid`, allowing the default Sender ID configured and approved on the EgoSMS account. A custom sender ID must be the exact approved value and no more than 11 alphanumeric characters.

`Status: "OK"` means that EgoSMS accepted the message; it does not confirm handset delivery. OID saves `MsgFollowUpUniqueCode`. Delivery reports arrive asynchronously at the Otya webhook and update the receipt state. EgoSMS's `Balance` method is also implemented for the Local wallet.

### Credentials and callback token

Do not put these values in GitHub, GitHub Actions, Wrangler `[vars]`, source code, mobile apps, browser storage, logs or chat. Add the three values directly to the existing **Otya Cloudflare Secrets Store** with scope `workers`:

- `EGOSMS_USERNAME`: the live API username from EgoSMS Settings → API Settings.
- `EGOSMS_PASSWORD`: the live API password/API key from EgoSMS Settings → API Settings.
- `EGOSMS_WEBHOOK_PATH_TOKEN`: a random 64-character lowercase hexadecimal token (32 random bytes). Generate it locally, for example with `openssl rand -hex 32`. Use the same value in Cloudflare Secrets Store and in the callback URL below.

The OID Worker binds those secret names from Secrets Store. The production code is already set to the live endpoint. The SMS enable switch remains false until all three secret values exist, the D1 migration has been applied, and the live configuration has been verified.

Choose the funded, owner-approved personal account until formal company-account migration is complete. Do not substitute the separate Otya channel credentials solely because that channel is available. Confirm the Local wallet balance using the selected account’s API credentials before enabling sends.

Configure the **Delivery Report URL** in EgoSMS Settings → API Settings (not the inbound SMS forwarding field) as:

```text
https://api.otya.site/v1/webhooks/egosms?token=YOUR_64_CHARACTER_TOKEN
```

Replace the placeholder with the exact value stored as `EGOSMS_WEBHOOK_PATH_TOKEN`. Do not publish or share the completed URL. Otya checks the token in constant time, limits the callback body, stores a privacy-minimal receipt, and acknowledges a valid callback with HTTP 200. The callback body is matched using `MsgFollowUpUniqueCode` and a keyed digest of the recipient. It does not accept callback data as proof of account identity.

The OID and OEnd Worker observability settings must redact query strings. Do not enable callback delivery until the redaction setting is confirmed on both Workers. The callback token is a separate secret; it is not the EgoSMS API password. OID accepts existing 48-character lowercase hexadecimal tokens for compatibility and 64-character lowercase hexadecimal tokens for new rotations. Coordinate any rotation in Secrets Store and the provider callback without exposing either value. SMS transport refuses to send when the bound callback token is absent or malformed. This check does not by itself verify that the provider URL holds the same token; complete authenticated staging acceptance first.

### Private Opoint service-binding API

- Opoint clients call `POST /v1/opoint/account/phone/request` with the user's active company context and JSON `{ "phone_number": "+2567XXXXXXXX" }`.
- Opoint clients call `POST /v1/opoint/account/phone/verify` with JSON `{ "otp": "A1234" }`.
- OEnd routes these calls to Opoint; Opoint checks active company membership and uses the private OID service routes `/internal/opoint/phone/request` and `/internal/opoint/phone/verify`.
- The private calls require the dedicated `OPOINT_PHONE_SERVICE_TOKEN` and `x-otya-service: opoint`. This credential is distinct from `OPOINT_INVITE_SERVICE_TOKEN`.
- Legacy public `/auth/phone/*` and `/v1/auth/phone/*` paths stay retired. All products should use the explicit new OID account endpoints when the shared rollout is enabled.

A code expires after 10 minutes. Sends are capped per account, phone number and source IP, and share an atomic provider-wide reservation limit across Atlas and OID. The email-first default is 10 attempted sends per 24-hour counter window; configure EGOSMS_DAILY_SEND_LIMIT (1–10,000) to a reviewed wallet/traffic budget. Invalid overrides fail closed. Reservations count even on ambiguous or failed sends; this is a volume cap, not an exact currency cap. Verification is capped at five attempts. A verified number cannot be silently replaced from a normal profile edit; account recovery is required. Both the authenticated account route and private Atlas membership route require a verified account email. Routine sign-in, account email verification, recovery and normal notices remain email-first; ordinary receipts remain in the authenticated app inbox. SMS is for an explicit essential phone-ownership proof, not an automatic fallback, routine sale notification or marketing message. Phone verification does not enable phone login or phone-based password recovery.

### Live rollout gates

1. Add the EgoSMS username, password and callback token to the Otya Secrets Store using the exact names above. Provision the separate `OPOINT_PHONE_SERVICE_TOKEN` for both OID and Opoint; do not reuse the staff-invitation token.
2. Confirm the sender ID configured in EgoSMS is approved for Otya traffic, or leave Otya's sender-ID override blank to use the account default.
3. Set the **Delivery Report URL** in the selected EgoSMS account to the HTTPS callback documented above, using exactly the same newly generated token as Cloudflare Secrets Store. Do not configure the inbound Forward Message URL for delivery receipts. Keep SMS sends disabled while coordinating both changes; never paste the token or completed callback URL into tickets, GitHub, logs or chat.
4. Apply `20261125_phone_verification_challenges.sql` to the existing OID D1 database through the reviewed deployment migration. The migration adds phone challenges, delivery receipts and the required index; it does not replace account tables.
5. Keep `EGOSMS_ENABLED=false` until OID and Opoint both have the dedicated service-secret binding, the OID D1 schema is verified, and the Opoint membership-gated path passes staging acceptance.
6. After a successful balance check, callback preflight and staging acceptance, authorize one controlled live test message to an Otya-controlled number. Confirm the provider follow-up code, receive the delivery report, and verify that the receipt is associated with the same challenge. If verification fails, keep or return both OID SMS sending and Atlas phone verification to disabled; do not retry blindly.
7. Review the shared send limit, monitor the EgoSMS Local wallet balance and message costs. Do not bulk-send tests or send OTPs to users without a user-requested verification flow.

There is no sandbox assumption in this production configuration. Automated development tests mock the provider response and do not spend live SMS credit. Production live sends must be explicitly enabled after the gates above pass.

Delivery reports are stored and reconciled to a matching challenge in a single D1 transaction. The authenticated callback emits only fixed diagnostic outcomes (`correlated`, `stored-unmatched`, `recipient-mismatch`, or `unknown`) and a normalized reported status. No phone number, digest, tracking code, token, or message is logged. `stored-unmatched` can be an early callback or an unrelated message; it is not evidence of successful account verification. Provider-dashboard delivery alone is not acceptance of the OID API path. The existing hourly cleanup retains delivery receipts for seven days after the last accepted report, pruning at most 500 older rows per run; challenges retain the existing 24-hour reconciliation window. Keep aggregate operational metrics instead of extending recipient-level storage. This does not change the email-first policy or enable paid sends.


## Otya Cloud Connector OAuth (development-only foundation)

OID owns the MCP OAuth authorization server. The implementation is additive and disabled by default through OTYA_MCP_OAUTH_ENABLED=false. It does not change ordinary Otya account JWTs, refresh-token sessions, sign-in, password recovery or browser cookies.

- Authorization Server Metadata is served privately to OEnd at /.well-known/oauth-authorization-server; OEnd validates and publishes the canonical public metadata.
- Public OAuth routes use the existing OEnd /v1/auth/* gateway: GET /v1/auth/mcp/authorize, POST /v1/auth/mcp/token and POST /v1/auth/mcp/revoke.
- Authorization uses exact redirect URI matching, transaction-specific PKCE S256, a resource parameter fixed to https://api.otya.site/mcp, state, explicit OID user consent and issuer identification.
- App owners can create and revoke development pre-registered clients through their existing signed-in Otya Space session. Third-party MCP clients can also use validated HTTPS Client ID Metadata Documents; arbitrary Dynamic Client Registration is not enabled.
- OID issues opaque, ten-minute resource-specific access tokens and rotating refresh tokens. Only token hashes are stored. Refresh-token reuse revokes the token family.
- OEnd-only consent-context, consent-response and resource-token verification routes require the OEnd service-binding marker and are blocked from the public /v1/auth gateway.
- Users can list and revoke their own Otya Cloud Connector grants. App owners can revoke their own client registrations.
- OAuth lifecycle events record client/user references and scopes only. Tokens, codes, PKCE verifiers and raw request payloads are not written to the audit table.

Migration 20261215_mcp_oauth.sql is source-only until deliberately applied to isolated development OID D1. Do not apply it to production or enable the flag as part of this source implementation.
