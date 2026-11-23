# Telegram communications-only policy and implementation record

**Decision date:** 23 November 2026  
**Status:** Implemented in production and verified by guarded release and live smoke tests  
**Owner:** Otya platform

## Decision

Telegram is an outbound communications channel only. It may carry Otya-approved notifications, announcements, public posts, product/release updates and event notices. It must not participate in account identity, sign-in, account linking, verification, OTP delivery, MFA, recovery or owner-device enrollment.

## Prohibited identity and security uses

Retired Telegram-based:
- sign-in, registration, account creation and session creation;
- OAuth/OIDC, Login Widget, account linking and connected identity flows;
- OTP delivery, phone verification and password/account recovery;
- MFA, owner-device enrollment or privileged step-up verification;
- Telegram Mini App authentication or use of initData to establish an Otya account session.

OID remains the account identity authority. Verified email and approved Google sign-in are supported; configured authenticator TOTP and single-use recovery codes provide two-step verification. Email OTP delivery remains on OID/Resend. The O app trusted-device ceremony is email OTP → TOTP/recovery code → device-bound owner grant.

## Allowed communications uses

Keep the OEnd-owned Telegram bot and notification/publishing integrations for:
- product and service announcements;
- release/update posts and event notices;
- approved channel/community communications;
- operational notifications where the user-facing notice is appropriate.

Telegram webhook authentication, replay protection, idempotency, rate limits and message sanitisation remain required. Inbound Telegram text is untrusted input and must never be interpreted as authorization or approval for privileged operations. Bot token and webhook secret remain bound to OEnd only; do not move them back to OID.

## Production implementation evidence

On 23 November 2026, the guarded OEnd production release deployed the canonical runtime Workers: o, obackup, oend, oid, omy and opoint.

The follow-up guarded release:
- removed OID Telegram Login client secrets and Telegram Mini App token binding;
- removed stale OID Login username and redirect text variables by making Wrangler's declared configuration authoritative;
- preserved OEnd Telegram bot and webhook secrets for communications;
- added a live smoke assertion that https://otya.site/api/auth/telegram/status returns HTTP 410;
- passed the complete production deployment workflow and live public smoke checks.

The O app's owner-device change was merged to its repository main after Flutter analysis, all 19 tests, Android debug APK build and APK-output verification passed. This was not a signed production APK publication.

OHub and Opoint public documentation now prohibit Telegram identity, account linking and OTP use. The OHub collaborator handoff, OEnd readiness register and credential inventory record this production state.

## Verification and operational safeguards

- Keep the OEnd bot token and webhook secret. They are notification/publishing credentials, not identity credentials.
- Keep all retired OID Telegram-auth endpoints disabled. Legacy routes fail closed with HTTP 410.
- Keep TOTP/recovery enforcement on privileged owner actions. Never replace it with email-only verification.
- Do not delete D1 databases, R2 archives, Worker bindings or compatibility routes as cosmetic cleanup.
- A code merge is not a production deployment. Record validation, deployment, live HTTP checks and physical-device acceptance separately.

## Omy runtime naming

The Cloudflare Worker name is omy. The former omy-play Worker was deleted as part of the rename; this was not a rollback. The OtyaHQ/Omy_Play GitHub repository remains the product source for Omy Play. The API compatibility prefix /omy-play is a route that targets the canonical omy Worker, not a separate Worker.

## Remaining acceptance boundaries

The Telegram identity retirement and OID production binding cleanup are complete, but separate communications delivery verification remains: publish a real approved channel announcement and event notice, verify rendering/delivery, and observe webhook/idempotency behavior. Do not claim this end-to-end communications acceptance solely from the auth smoke test.
