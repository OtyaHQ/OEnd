# Otya ID — Cloudflare Worker

Shared identity and account-security service for **OID**. It powers registration, email/password and passwordless email-code sign-in, Google sign-in, email verification, password recovery, authenticator-based two-step verification, sessions, consent and account controls. Telegram is not an identity, account-linking, phone-verification or OTP provider.

## Architecture

OTYA Auth owns identity and security. It does not own the user's local music, video or file library.

- Local OTYA playback must work without signing in.
- Local media scanning must not depend on the auth service.
- Account features can use the stable OTYA `user_id` from the JWT `sub` claim.
- Backup, sync and connected features may require an account.
- Phone numbers and recovery details are optional account-security information.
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

OTYA owner and account step-up verification use an authenticator app (TOTP) and single-use recovery codes. The TOTP encryption key is stored in Cloudflare Secrets Store and bound to the OID Worker as `ACCOUNT_ENCRYPTION_KEY`. Do not store this key in GitHub or rotate it without first migrating encrypted TOTP records.

Telegram is not an authentication or account-linking provider. The Telegram bot is reserved for announcements, release posts and event notifications.

## Email provider

OTYA uses **Resend** for verification, password reset, welcome and security email.

### Private Opoint staff invitations

The Auth Worker owns the private `POST /internal/notifications/opoint/staff-invitation` service-binding route. It sends invitation messages on behalf of Opoint using the existing Resend account; Opoint does not receive a Resend API key. The route rejects requests without both the expected `x-otya-service: opoint` marker and a high-entropy shared service secret. The former private `/internal/notifications/retired-internal-path` path remains as a transition alias for the retired Cloudflare API only and is not a public API. New callers must use the Opoint path.

Invitation role values use Opoint's canonical membership roles: `ADMIN`, `MANAGER`, `CASHIER`, `AGENT`, `ACCOUNTANT` and `AUDITOR`; `OWNER` is deliberately not an assignable invitation role and ownership changes require a separate controlled process. `ATTENDANT`, `MANAGING_DIRECTOR` and `CHAIRMAN` remain temporarily accepted only for the retired legacy caller and are not part of the canonical role model. To enable this integration after an approved isolated Opoint deployment, generate a unique high-entropy value and set the exact same value as a Worker secret in both Opoint and Otya Auth:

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
| POST | `/auth/phone/request` | Bearer JWT | Request optional phone verification SMS via EgoSMS |
| POST | `/auth/phone/verify` | Bearer JWT | Verify and consume a one-time SMS code |
| POST | `/auth/delete-account` | Bearer JWT | Delete account and revoke tokens |
| GET | `/auth/verify` | Bearer JWT | Validate JWT |
| GET | `/auth/me` | Bearer JWT | Legacy/basic account response |
| PATCH | `/auth/me` | Bearer JWT | Legacy/basic profile update |
| POST | `/auth/backup` | Bearer JWT | Write Google Drive backup |
| GET | `/auth/backup` | Bearer JWT | Read Google Drive backup |
| DELETE | `/auth/backup` | Bearer JWT | Delete Google Drive backup |

## Account information

Signup stays small: email, authentication credential, optional name and legal consent. Users can later add profile photo, verified phone, recovery email, country/region, locale and timezone.

Do not collect date of birth, gender, physical address, national ID/passport data or precise location unless OTYA has a clear future need and matching privacy controls.

## Token and OTP contract

- **Access token:** HS256 JWT, 15-minute TTL. Payload: `{ sub, email, iat, exp }`.
- **Refresh token:** random token stored in KV with a 30-day TTL.
- **Email verification/password-reset OTP:** exactly **5 characters** matching `^[A-Z][0-9]{4}# Otya ID — Cloudflare Worker

Shared identity and account-security service for **Otya ID**. It powers registration, login, Google sign-in, email verification, password recovery, optional phone verification, linked identities, JWT issuance, consent and account security.

## Architecture

OTYA Auth owns identity and security. It does not own the user's local music, video or file library.

- Local OTYA playback must work without signing in.
- Local media scanning must not depend on the auth service.
- Account features can use the stable OTYA `user_id` from the JWT `sub` claim.
- Backup, sync and connected features may require an account.
- Phone numbers and recovery details are optional account-security information.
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

### Telegram notifications only

The Telegram bot is retained for public announcements, product release posts and event notifications. It is not an OTYA sign-in, identity-linking, phone-verification or OTP provider. Legacy Telegram account-auth endpoints return HTTP 410. Optional phone verification uses the separate OID-owned EgoSMS adapter described below. Keep the Telegram bot token and webhook secret only on OEnd, the notification transport owner.

## Email provider

OTYA uses **Resend** for verification, password reset, welcome and security email.

### Private Opoint staff invitations

The Auth Worker owns the private `POST /internal/notifications/opoint/staff-invitation` service-binding route. It sends invitation messages on behalf of Opoint using the existing Resend account; Opoint does not receive a Resend API key. The route rejects requests without both the expected `x-otya-service: opoint` marker and a high-entropy shared service secret. The former private `/internal/notifications/retired-internal-path` path remains as a transition alias for the retired Cloudflare API only and is not a public API. New callers must use the Opoint path.

Invitation role values use Opoint's canonical membership roles: `ADMIN`, `MANAGER`, `CASHIER`, `AGENT`, `ACCOUNTANT` and `AUDITOR`; `OWNER` is deliberately not an assignable invitation role and ownership changes require a separate controlled process. `ATTENDANT`, `MANAGING_DIRECTOR` and `CHAIRMAN` remain temporarily accepted only for the retired legacy caller and are not part of the canonical role model. To enable this integration after an approved isolated Opoint deployment, generate a unique high-entropy value and set the exact same value as a Worker secret in both Opoint and Otya Auth:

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
| POST | `/auth/phone/request` | Bearer JWT | Retired; returns HTTP 410 (`TELEGRAM_OTP_DISABLED`) |
| POST | `/auth/phone/verify` | Bearer JWT | Retired; returns HTTP 410 (`TELEGRAM_OTP_DISABLED`) |
| POST | `/auth/delete-account` | Bearer JWT | Delete account and revoke tokens |
| GET | `/auth/verify` | Bearer JWT | Validate JWT |
| GET | `/auth/me` | Bearer JWT | Legacy/basic account response |
| PATCH | `/auth/me` | Bearer JWT | Legacy/basic profile update |
| POST | `/auth/backup` | Bearer JWT | Write Google Drive backup |
| GET | `/auth/backup` | Bearer JWT | Read Google Drive backup |
| DELETE | `/auth/backup` | Bearer JWT | Delete Google Drive backup |

## Account information

Signup stays small: email, authentication credential, optional name and legal consent. Users can later add profile photo, verified phone, recovery email, country/region, locale and timezone.

Do not collect date of birth, gender, physical address, national ID/passport data or precise location unless OTYA has a clear future need and matching privacy controls.

## Token and OTP contract

- **Access token:** HS256 JWT, 15-minute TTL. Payload: `{ sub, email, iat, exp }`.
- **Refresh token:** random token stored in KV with a 30-day TTL.
.
- **Passwordless email sign-in OTP:** exactly **5 characters**, expires after 10 minutes, and is single-use. Only a purpose-bound HMAC digest is stored in OID D1; plaintext codes are sent through the existing Resend adapter and never persisted. New requests supersede the previous code. Sends and verification attempts are rate-limited by hashed email and IP identifiers. Successful email-code sign-in still passes the existing Otya two-step verification and session-registration gates.
- The new sign-in endpoints are separately schema-gated. Existing password, registration and Google sign-in remain available if the additive OTP migration has not yet been applied.

## Branding

The public identity product is **Otya ID**. The account is a supporting part of Otya, not a separate product. Otya is the public product brand. For provider accounts still contracted in an individual's name, the verified account holder remains the legal account identity until incorporation and formal provider approval.

## SMS and optional phone verification (EgoSMS)

OID remains the identity authority: it generates and verifies OTPs. EgoSMS is only the SMS transport. It cannot create accounts, authenticate sessions, verify OTPs, or enable phone-number sign-in. Resend remains the email provider. Telegram remains for announcements and event notifications only.

The initial feature is optional phone verification for a signed-in Otya Account. POST /auth/phone/request accepts a bearer token and JSON { phone_number: "+2567XXXXXXXX" }. OID generates the existing A1234 code, stores only its HMAC digest, and gives it a 10-minute expiry. POST /auth/phone/verify accepts the same bearer token and JSON { otp: "A1234" }; a successful challenge is consumed once. A verified number cannot be changed through a routine profile update; account recovery is required.

Sending is disabled by default. EgoSMS Status: OK means provider acceptance, not handset delivery. The integration stores the provider follow-up code and does not automatically retry an ambiguous timeout, because EgoSMS does not document an idempotency key for SMS send requests. No delivery callback is enabled in this initial integration.

Set credentials as OID Worker secrets; do not place them in source control, mobile apps, browser storage, GitHub issues, or chat messages:

```sh
npx wrangler secret put EGOSMS_USERNAME
npx wrangler secret put EGOSMS_PASSWORD
```

The Worker is configured to fail closed:

```toml
EGOSMS_ENABLED = "false"
EGOSMS_ENV = "sandbox"
EGOSMS_SENDER_ID = ""
```

Set the exact sender ID after EgoSMS has approved it. Keep sending disabled until the sandbox route, credentials, sender ID, destination normalization, response handling, and delivery behavior have been checked. Live mode is a separate reviewed release step; do not switch EGOSMS_ENV to live or enable live SMS merely because sandbox credentials work.

EgoSMS accepts a SendSms JSON request with API username/password in the request body. Uganda phone numbers are sent without the leading + (for example 2567XXXXXXXX). The response MsgFollowUpUniqueCode is stored for support and reconciliation; it is not proof of delivery or identity.
