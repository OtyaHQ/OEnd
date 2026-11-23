# Otya ID — Cloudflare Worker

OID is Otya's shared identity and account-security service. It owns account registration, email/password and email-code sign-in, Google identity, email verification, password recovery, authenticator-based two-step verification, sessions, linked notification destinations, consent and account controls.

OID does not own users' local music, video or file libraries. Omy Play's local playback and media scanning must remain functional without OID or an internet connection.

## Identity and security rules

- Email/password and single-use email codes are Otya account sign-in methods.
- Google sign-in is available for accounts linked to Google.
- Authenticator (TOTP) and recovery codes are used when an account has two-step verification enabled.
- Telegram is an optional notification and messaging destination for Otya notices, announcements, product updates and events. It is **not** a sign-in provider, OTP delivery service, phone verifier, authenticator, second factor or account-recovery method.
- Telegram linking requires an existing authenticated Otya account. The OIDC/widget and Mini App flows only validate and attach a notification destination; they do not create Otya accounts, mint sessions or issue access/refresh tokens.
- Owner-device enrollment uses the already verified Otya email and a one-time code. Telegram is not part of owner access or elevated verification.
- Telegram Gateway phone verification is retired. Legacy `/auth/phone/request` and `/auth/phone/verify` endpoints return HTTP 410. Do not add a Telegram-based OTP fallback. A future phone-verification feature requires an explicitly approved non-Telegram provider and its own security/privacy review.

## Core resources and deployment

Production binds the existing OID D1 database and AUTH_KV namespace declared in `wrangler.toml`. Apply the checked-in migrations using the repository deployment workflow. Do not create duplicate production databases or substitute test IDs.

Required runtime secrets:

```sh
wrangler secret put AUTH_JWT_SECRET
wrangler secret put RESEND_API_KEY
```

Google identity uses the configured `GOOGLE_CLIENT_ID` and registered OAuth client configuration. Keep all sensitive provider values server-side.

## Telegram notification configuration

The public Telegram bot/webhook is owned by OEnd. OID provides the private account-linking and Mini App verification endpoint. The central bot token and webhook secret remain in Cloudflare Secrets Store and are consumed only by the Workers that need them.

Optional OIDC/widget linking credentials:

```sh
wrangler secret put TELEGRAM_LOGIN_CLIENT_ID
wrangler secret put TELEGRAM_LOGIN_CLIENT_SECRET
```

These are used only to prove control of a Telegram destination while the user is already signed in to Otya. Do not configure a Telegram Gateway token. Do not use Telegram Login as a way to create a new Otya account or sign in.

## Email provider

OID uses Resend for registration verification, passwordless email sign-in, password reset, security notices and account-related messages. Keep Resend API credentials in Cloudflare Worker secrets/Secrets Store. Never expose them in client code or another product Worker.

## Private Opoint staff invitations

OID owns the private `POST /internal/notifications/opoint/staff-invitation` service-binding route and sends invitation messages using the shared Resend provider. Opoint must not receive a Resend API key. The route requires the `x-otya-service: opoint` marker and a high-entropy shared service secret; it must never be attached to a public route, workers.dev hostname or preview URL.

Canonical invitation roles are `ADMIN`, `MANAGER`, `CASHIER`, `AGENT`, `ACCOUNTANT` and `AUDITOR`. `OWNER` is not assignable by invitation; ownership changes require a separate controlled process. Legacy role aliases are transitional only and should be removed after the retired caller is fully gone.

## API summary

All endpoints return JSON and use no-store responses for identity/security data.

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Email/password registration with legal consent |
| POST | `/auth/login` | Email/password sign-in; existing TOTP/recovery gate applies |
| POST | `/auth/login/otp/request` | Request a purpose-bound passwordless email sign-in code |
| POST | `/auth/login/otp/verify` | Consume email code and complete the normal session/MFA gates |
| POST | `/auth/google` | Verify Google identity and sign in/register |
| POST | `/auth/refresh` | Rotate a refresh token |
| POST | `/auth/logout` | Revoke a refresh session |
| POST | `/auth/forgot-password` | Request an email password-reset code |
| POST | `/auth/reset-password` | Reset password and revoke existing refresh sessions |
| POST | `/auth/send-verification` | Send account email verification code |
| POST | `/auth/verify-email` | Verify account email |
| GET/PATCH | `/auth/account` | Read/update the authenticated account profile and linked destinations |
| POST | `/auth/telegram/start` | Start authenticated Telegram notification-destination linking |
| GET | `/auth/telegram/callback` | Complete Telegram destination linking; never issues an Otya session |
| POST | `/auth/telegram/miniapp` | Validate signed Mini App data and link to an existing Otya session |
| POST | `/auth/2fa/*` | Manage authenticator-based two-step verification and recovery codes |
| GET/POST/DELETE | `/auth/sessions` | List and manage authenticated sessions |
| POST | `/auth/admin/start` | Send verified-email owner-device enrollment code |
| POST | `/auth/admin/verify-otp` | Verify owner-device email code and create a short-lived completion marker |
| POST | `/auth/admin/mobile-grant` | Issue device-bound owner grant after email verification |
| POST | `/auth/phone/request`, `/auth/phone/verify` | Retired; returns HTTP 410 until an approved non-Telegram phone provider exists |
| POST | `/auth/delete-account` | Delete the account and revoke its sessions |
| GET | `/auth/verify`, `/auth/me` | Validate token / legacy account response |
| POST/GET/DELETE | `/auth/backup` | Manage supported Google Drive backup metadata |

## Token, OTP and session contract

- Access tokens are short-lived HS256 JWTs. Refresh tokens are random, stored server-side and revocable.
- Email verification, password reset and passwordless sign-in codes are five characters, single-use, purpose-bound, time-limited and rate-limited. Only digests are persisted; plaintext codes are sent using Resend and are never written to logs.
- New code requests supersede earlier codes for the same purpose.
- Successful email-code sign-in passes through existing TOTP/recovery checks and session-registration gates.
- Elevated owner-device enrollment additionally requires the Otya email to be verified and on the approved owner allowlist. The email code is single-use; a completion marker is short-lived and consumed before the device-bound owner grant is issued.
- Telegram link callbacks never set Otya access/refresh cookies or return credentials that can be used as a session.

## Account data and privacy

Signup should collect only the information needed for account creation: email, authentication credential, optional name and legal consent. Profile photo, verified phone, recovery email, country/region, locale and timezone are optional. Phone verification is currently unavailable without a separate approved non-Telegram provider.

Do not collect date of birth, gender, physical address, national ID/passport data or precise location unless a documented product need and matching privacy controls are approved.

## Branding

The identity product is **Otya ID**. The account is a supporting service of Otya, not a separate public product. Preserve the approved Otya/OID naming and product boundaries in code, deployment configuration and public UX.
