# Telegram communications-only migration

**Decision date:** 23 November 2026  
**Status:** Approved target; implementation and production verification pending  
**Owner:** Otya platform

## Decision

Telegram is a communications channel only. It may be used for Otya-approved notifications, announcements, public posts, release/update notices and event communications. It must not participate in account identity, authentication, verification or recovery.

## Prohibited identity and security uses

Retire all Telegram-based:
- sign-in, registration, account creation and session creation;
- OAuth/OIDC, Login Widget and account-linking flows;
- OTP delivery, phone verification and password/account recovery;
- MFA, owner-device enrollment or privileged step-up verification;
- Telegram Mini App authentication or any use of Telegram initData to establish an Otya account session.

Email remains the approved OTP delivery channel through the existing OID and Resend integration. Other first-party sign-in methods remain governed by the OID identity policy.

## Allowed communications uses

Keep the OEnd-owned Telegram bot and its notification/publishing integrations for:
- operational notifications and service incidents;
- product announcements and release/update posts;
- events and scheduled notices;
- approved community/channel posts and discussion routing.

Telegram webhook authentication, replay protection, idempotency, rate limits and message sanitisation remain required. Inbound Telegram text is untrusted input and must never be interpreted as authorization or approval for privileged operations.

## Migration sequence

1. Remove Telegram from sign-in, account settings, recovery, phone-verification and OTP UI.
2. Replace the Otya Admin email-plus-Telegram enrollment ceremony with a reviewed first-party strong factor; do not silently weaken privileged access to email-only without a separate risk review.
3. Retire Telegram OIDC, Login Widget, Gateway and Mini App identity handlers; make legacy auth endpoints fail closed with a clear retired response.
4. Remove Telegram identity callbacks and auth-specific credentials/secrets only after code references, deployed bindings, clients and active sessions are checked.
5. Preserve the separate OEnd Telegram notification webhook, bot token, webhook secret and publication workflows.
6. Update contract tests, smoke tests, runbooks and public documentation to prove Telegram cannot create or elevate an Otya session and cannot deliver OTPs.
7. Deploy through the guarded production workflow and verify email sign-in, email OTP, admin step-up, bot notifications, posts, updates and events independently.

## Omy runtime naming clarification

The product source repository `OtyaHQ/Omy_Play` is the Omy Play application and must not be deleted as part of Worker cleanup. The current Cloudflare production Worker inventory contains `omy`, not a separate `omy-play` Worker. OEnd's current production manifest binds `OMY_API` to service `omy`. Preserve the deployed `omy` runtime and its compatibility route until mobile/API consumers have been verified. Do not interpret this as a rollback or restore of the old Worker name.

## Safety gates

- No production Worker, D1 database, KV namespace, R2 bucket, queue, secret or DNS route is deleted as cosmetic cleanup.
- Do not remove the Telegram bot token or webhook secret while the notification/publishing integration still uses them.
- Do not remove the Telegram bot, channel, webhook or publishing automation.
- Do not disable existing admin protection until the replacement strong factor is implemented and tested.
- Keep existing account records intact; any legacy linked Telegram identity may be retired through a separately reviewed, user-safe data migration.
- A source merge is not a production deployment. Record CI, staging and live verification evidence separately.

## Current inspection evidence

The connected Cloudflare account currently lists six production Workers: `o`, `obackup`, `oend`, `oid`, `omy` and `opoint`. The live `omy` Worker owns the existing `api.otya.site/omy-play*` compatibility route. The OEnd repository still contains Telegram OIDC/linking code, Telegram Mini App auth code and an Admin email-plus-Telegram second-factor flow. The migration is therefore not complete until those paths are retired and tested.
