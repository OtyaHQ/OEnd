# Otya Messaging & Notification Standard

**Status:** Canonical ecosystem standard  
**Owner:** OEnd / OID communications platform  
**Applies to:** Otya, Omy Play, Opoint, O, OHub and future approved products

## Current customer-channel amendment — 24 December 2026

The owner has approved Firebase Cloud Messaging for Otya Client, alongside an Otya-owned durable inbox, and confirmed that Otya is retail-only (no lending, installment or customer debt messages). This amendment governs the *target* for the new customer app; the older Opoint/Omy-specific restrictions below describe existing legacy routes and are not authorization to activate customer messaging.

- OID remains sole authentication authority. Customer enrollment is email-first. Phone ownership proof is a separate exceptional step for an already email-verified account; do not introduce phone-first sign-in or enrollment. Existing authenticated staff verification and retired generic OID phone routes must not be repurposed or weakened.
- FCM may deliver a generic Otya inbox-refresh hint to an authorized, consented customer installation only; the content and receipt state remain behind authenticated Otya APIs. The current customer adapter is disabled by default, does not use legacy media credentials, and has no live registration or sender wiring. Sign-in, receipts, catalog and inbox must continue without Firebase. Firebase Auth, Firestore, and Firebase Storage are outside the approved scope.
- Retail messages use confirmed purchase/return/warranty events and account/security status only; never advertise installment repayment, lending, or agency-wallet balances. No account identifiers, phone numbers or financial amounts in push data. SMS OTP and urgent receipts require a separately approved transport and consent/policy controls. Preserve all legacy delivery and recovery paths until tested retirement.

## Shared account verification amendment — 28 December 2026

OID is the sole SMS OTP authority. The existing Atlas membership-gated Opoint routes remain private at the OID boundary; the explicit authenticated OID account phone routes are a separate, disabled-by-default rollout. They use the same challenge, per-user/phone/IP quotas and provider-wide send reservation, and require an already verified account. The legacy generic phone routes stay retired. No phone-first enrollment, sign-in, password recovery, marketing or arbitrary-message sending is authorized by this amendment.

EgoSMS is a transport, not an identity provider. Keep the master send switch and shared-account rollout switch disabled until the selected account's credentials, approved sender, wallet, authenticated delivery callback, schema and controlled end-to-end delivery are proven. The shared 24-hour reservation limit defaults to 10; review it against the funded wallet and expected traffic before enabling it. It counts attempted sends, not guaranteed currency spend. Ambiguous sends consume a reservation and are not retried automatically. Provider acceptance is not delivery.

Local credential, callback-format, sender and daily-limit validation precedes challenge replacement or spend reservations. Disabling outbound sends does not invalidate a previously dispatched, unexpired authenticated challenge; the separate shared-account rollout gate still controls shared verification. Only challenges whose submission was accepted or whose outcome was ambiguous can be consumed. A callback must carry exactly one token. These controls apply to both shared OID and private Atlas routes.

**30 December 2026 production recheck (read-only):** recent OID scheduled readiness samples reported provider available, wallet low, callback secret format valid and sending disabled. The three expected database tables exist; no retained challenge or delivery receipt rows were observed. Retention means this is not a claim about all historical messages. The local-wallet response verifies the configured credentials can read the balance, not that the sender or authenticated callback is approved. Do not infer successful Otya-managed delivery from direct provider messages. No new SMS was sent during this inspection. Keep sending gated until the callback and owner-approved end-to-end acceptance are proven and wallet readiness is addressed.

## Email-first security delivery decision — 28 December 2026

The owner prioritizes email OTPs and reserves paid SMS for serious or essential use. OID uses direct Resend for regular sign-in codes, account verification and password recovery. Ordinary purchase receipts and status updates belong in the authenticated Otya inbox; email may carry appropriate transactional notices. Direct FCM is an optional generic inbox-refresh hint. No routine receipt SMS, broadcast SMS, automatic fallback to SMS when email fails, or SMS sign-in/password recovery is enabled.

Both the existing private Atlas phone verification and any separately approved shared OID phone-ownership rollout require a signed-in, email-verified account and an explicit verification request. An already verified phone does not receive another OTP. Changes to verified numbers require account recovery, not silent replacement. The launch budget is 10 total provider reservations per 24-hour window across both routes, with existing account, number, IP, resend cooldown and retry controls. Keep provider credentials server-side, confirm the approved sender and callback, and enable only after controlled evidence. A separately approved serious-security-alert SMS category may be considered after recipient, trigger, consent, rate, deduplication and delivery policies are implemented; no arbitrary-message API is introduced.

## Direct integration decision — 28 December 2026

The owner has retired Appwrite from the intended Otya ecosystem. Do not introduce an Appwrite project, session bridge, webhook, API key, managed FCM transport or duplicate account store. OID owns authentication, verification, recovery and verified contact ownership; OEnd exposes the existing Cloudflare service-bound APIs; Atlas owns retail transactions and receipt authority. EgoSMS and Resend integrate with the OID/OEnd boundary directly. The dedicated Otya Client FCM HTTP v1 transport sends only generic inbox hints, with the existing Cloudflare runtime and environment-specific server credential; it is not an identity or business-data dependency.

The earlier Appwrite draft (OEnd #583) is superseded and must not be merged. Recover its independent Atlas gateway, receipt authorization, communications consolidation and portable rehearsal changes on current main, without Appwrite and with coordinated Atlas contract tests. Existing production services, data and legacy client paths are retained until their replacements pass acceptance. Empty Appwrite infrastructure is not needed by this architecture; verify there are no remaining callers, revoke any obsolete dedicated credentials/callbacks, and obtain explicit resource-retirement approval before deleting projects.

An activation request does not override authentication, consent, credential scope, callback integrity, spend limits or exact-head release validation. Enable each intended production capability after its own acceptance evidence; do not activate unrelated/retired routes or duplicate infrastructure. Track live delivery separately from source readiness.

## 1. Shared communications identity

**Otya** is the common, user-visible communications identity for official Otya ecosystem messages. It is a communications brand and operating capability, not a new company, product login, identity provider or independent customer account.

Use the exact display name **Otya** for shared transactional email and approved cross-product service messages. Product names remain visible in the subject, heading and message context, for example:

- Otya · Omy Play
- Otya · Opoint
- Otya · Account
- Otya · O

The shared email sender is:

- **From:** `Otya <noreply@otya.site>`
- **Reply-To:** `support@otya.site`

Keep the sender address and display name consistent across OID, OEnd and product-triggered email. Do not create one sending domain, sender address or independent email provider per product merely to change the label. Before advertising `support@otya.site` as a monitored support address, confirm that its Cloudflare Email Routing destination reaches an actively monitored support inbox. The current routing configuration forwards it to a verified Otya destination, but mailbox monitoring coverage and response-time ownership have not yet been verified.

## 2. Platform ownership and target message flow

OID/OEnd own the shared communications control plane and provider credentials. Product services own the meaning and authorization of their business events. The diagram below is the target architecture, not a claim that every component has shipped: current Resend sends are primarily synchronous, and the current signed event ingress records minimal idempotent provider metadata rather than maintaining a complete per-message delivery state machine.

~~~text
Omy / Opoint / O / OEnd
        |
        | signed or service-bound, product-scoped event
        v
Otya (OID / OEnd)
        |
        +--> preference, consent and policy checks
        +--> approved templates and locale selection
        +--> durable outbox / queue / idempotency
        +--> provider adapter
        |
        +--> Resend: email
        +--> EgoSMS: Opoint phone-verification SMS only
        +--> Firebase Cloud Messaging: Omy app push
        +--> Telegram: public announcements and events only
        |
        v
provider callback / delivery event
        |
        v
receipt, suppression, retry, dead-letter and audit state
~~~

Products must not embed provider credentials or send email/SMS by calling providers directly from browsers, APKs or public clients. Product services submit a constrained event or call a private OID/OEnd service binding. OID resolves account email from the verified account record; callers must not supply an arbitrary recipient address for transactional notices.

## 3. Channel policy

| Channel | Allowed purpose | Product boundary |
|---|---|---|
| Email / Resend | Account verification, password recovery, security alerts, staff lifecycle notices, service notices and consented product updates | Shared Otya sender; product-scoped templates and event permissions |
| SMS / EgoSMS | Essential phone-number ownership verification explicitly requested by a signed-in, email-verified account | Existing private Atlas membership route and separately gated shared OID account route; no generic SMS, login, recovery, bulk or routine receipt messages |
| App push / FCM | Time-sensitive Omy app notifications and release/service hints | Omy app and its dedicated Firebase project; payload is a hint, authoritative state comes from Omy API |
| Telegram | Public announcements, posts, product/release updates and event notices | Public broadcast only; never sign-in, account linking, OTP, MFA, recovery or private staff notification |
| In-app notices | Product workflow status, approvals, service messages and relevant operational alerts | Rendered by the owning product; message source remains attributable to Otya |

A channel being available does not authorize a product to use it. Each message category must have an explicit owner, audience, trigger, data classification and delivery policy.

## 4. Message categories, consent and preferences

Classify every outbound message before enqueueing it:

1. **Account and security:** verification, sign-in/security alerts, password or authenticator changes, recovery and suspicious-session notices. These are essential account-security messages and are not marketing.
2. **Transactional product operations:** Opoint staff invitation, membership activation/suspension, assignment, approval and other necessary work notices; Omy requested account/service notices; owner-authorized O alerts.
3. **Service and release notices:** outages, maintenance, material policy changes and release availability. Distinguish essential service information from promotional copy.
4. **Product updates and marketing:** optional news, launch campaigns and promotional updates. Explicit opt-in is required. The current implementation stores one ecosystem-wide marketing preference (default off); product/channel-specific preferences and a public unsubscribe/suppression flow remain future work. Every marketing email must provide a working unsubscribe/preference path before any campaign is enabled.

Users must be able to manage optional product-update preferences without disabling essential account-security delivery. Record consent time, source and change history. Do not infer marketing consent from registration, an existing account, app use, push permission or a prior transaction.

### Current implementation and remaining gates

- OID source implements the authenticated `/auth/consent` endpoint and a default-off `user_consents.marketing_consent` preference with `consent_events` history. The live `otya-id-db` read-only inspection on 2026-11-26 showed that neither table had yet been materialized; the runtime creates them lazily on consent access/registration. PR [#409](https://github.com/OtyaHQ/OEnd/pull/409) aligned the lazy schema's user foreign keys and 0/1 constraint with the planned explicit migration (merged as source/tests only; not deployed).
- Omy exposes the intended account-wide preference in its account settings. Otya Space also exposes the same OID preference in **Preferences → Otya**; both controls are designed to update the same OID record, not separate local copies. Verify both in staging after the consent migration is applied.
- This is one account-wide preference for optional Otya news and promotions. It is not yet split by product, email/push/SMS channel or content category. Opoint SMS verification is a separate user-requested transactional flow and does not use this marketing setting.
- A public one-click unsubscribe token endpoint, centralized campaign suppression list, channel-specific preferences, and per-recipient marketing delivery history are not yet implemented. Live re-engagement/campaign sending therefore remains disabled and must continue to fail closed until those controls exist and are tested.
- **Resend API requirement:** the published `otya-updates-1` template includes the reserved `RESEND_UNSUBSCRIBE_URL` placeholder. This placeholder is automatically resolved by Broadcasts, not by Otya's individual-email adapter. Marketing sends through Resend's `/emails` endpoint require Otya to provide its own visible unsubscribe URL and both `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers. The current draft Omy campaign path does not yet supply those controls; do not enable it. See [Resend guidance](https://resend.com/pricing) and [Broadcast API overview](https://resend.com/blog/broadcast-api).
- Essential account, security and requested transactional email must remain independent of marketing consent. Never interpret a marketing opt-out as an account-wide email block.
- Current Resend sends are synchronous through the server-side adapter. The signed webhook validates and deduplicates provider events and stores minimal provider metadata; it does not yet provide a durable communication outbox, bounded retry scheduler, dead-letter review queue or a full accepted-to-delivered/bounced per-message ledger.

The release order for the pending staff/update email path is OID migration and private event-route deployment first, then Opoint transactional outbox deployment and acceptance, then Omy update campaigns only after the unsubscribe and suppression path is fully implemented. Opoint's production D1 already has the outbox table, but its event producer/dispatcher is still unmerged. OID PR [#393](https://github.com/OtyaHQ/OEnd/pull/393) and Opoint PR [#178](https://github.com/OtyaHQ/OPoint/pull/178) remain drafts; neither is a live feature.

The next implementation stage must add these capabilities without storing raw OTPs or unnecessary message bodies in an outbox: durable event identity and recipient reference, category/channel classification, send-time consent/suppression checks, signed unsubscribe tokens, idempotent attempts, bounded retries for safe failures, dead-letter review, and delivery-state reconciliation from verified provider events. Ambiguous provider outcomes must be recorded as unknown rather than blindly resent.

## 5. Shared OID phone ownership security contract

Atlas and Otya Client use one OID verification authority. Phone ownership is not phone sign-in, a password-reset method or a general SMS facility.

- Otya Client uses authenticated `POST /v1/auth/account/phone/request` and `POST /v1/auth/account/phone/verify`. The shared feature remains separately release-gated; the account screen offers it only when OID advertises availability.
- Atlas retains the private membership-gated product route: `/v1/opoint/account/phone/request` and `/v1/opoint/account/phone/verify`. OEnd forwards to the private Atlas API, which verifies active company membership and calls OID through the internal service binding with the dedicated `OPOINT_PHONE_SERVICE_TOKEN`. Technical route names are retained for compatibility.
- Both paths require an authenticated, email-verified account. OID creates the `A1234` code, stores only a keyed digest, enforces expiry, shared quotas and one-time consumption, and records delivery receipts. EgoSMS transports the message only.
- Uganda numbers normalize to `+256` format. A code expires after 10 minutes. Sending is bounded per account, number, IP and provider-wide budget; verification attempts are bounded. A verified account number cannot be silently replaced.
- No automatic send or resend, marketing SMS, bulk SMS, phone login or phone-based recovery. A failed phone-code check does not trigger authentication renewal or repeat the SMS.
- SMS content identifies Otya. Use only provider-approved senders. Provider acceptance is not handset delivery; authenticated delivery callbacks reconcile to the challenge. SMS cannot prove payment completion.

The generic legacy public OID paths `/v1/auth/phone/request` and `/v1/auth/phone/verify` remain retired. No provider credentials are distributed to either application.

## 6. Templates, content and visual identity

Use the Otya master artwork and approved product artwork without redrawing or substituting logos. Shared templates must use the same sender display name, consistent footer and verified links. Product context belongs in the message body and subject, not in a new sender account.

Every template needs:
- a stable name and alias, a category and an owning product/service;
- a clear subject, preheader, plain-text alternative and accessible HTML;
- a concise purpose, expiry/action where relevant and a verified destination URL;
- product attribution (Omy Play, Opoint, Otya Account or O);
- correct locale and timezone handling;
- no secrets, OTPs in analytics, internal service URLs or unnecessary personal data;
- a working preference/unsubscribe link for marketing categories only.

Do not duplicate templates just to create alternate sender labels. Fix the shared template and reuse it through a versioned alias. Keep the published template ID stable when compatibility requires it.

## 7. Reliability, security and observability

- Write the communication intent to a durable outbox in the same transaction as the product event where possible.
- Use idempotency keys scoped to product, event and recipient/category. A retry must not create duplicate messages.
- Use bounded retries, processing leases, dead-letter state and operational review. Never blindly retry an ambiguous SMS transport outcome.
- Verify Resend/EgoSMS webhook authenticity, timestamp/replay protections, event IDs and payload limits before updating receipts.
- Treat provider events as delivery evidence, not proof of the underlying account or financial action.
- Track accepted, delivered, bounced, complained, suppressed, failed, unknown and dead-letter outcomes.
- Respect provider suppression lists and user preferences. Do not retry a hard bounce, complaint or unsubscribed marketing recipient.
- Keep recipient resolution, provider secrets and routing on the server. Store secrets only in Cloudflare Secrets Store or the approved server secret manager.
- Redact OTP values, message bodies, phone numbers, email addresses and callback tokens from logs and traces. Query-string callback tokens must be redacted.
- Do not expose delivery logs or private recipient data in public status pages, OHub, GitHub issues or Telegram broadcasts.

## 8. Required release and acceptance gates

Before enabling a channel or message category in production, verify:

1. The product owner, event contract, audience and allowed data are documented.
2. The sender domain, reply-to route, SPF/DKIM/DMARC and provider webhook are verified.
3. Templates render correctly on mobile and desktop mail clients and include plain text.
4. Transactional versus marketing classification and consent checks are tested.
5. Queue/outbox idempotency, retry, suppression, dead-letter and webhook replay tests pass.
6. Opoint SMS is tested only after active membership, dedicated service secret, database migration, provider sender approval and callback verification are complete.
7. An isolated, controlled test confirms the provider receipt and end-to-end state; no customer bulk sends are used as tests.
8. A rollback and incident runbook exists, and monitoring alerts on delivery failures, complaints, queue age and unusual volume.

A source change or passing unit test is not a production activation. Migrations, secret provisioning, provider enablement and live sends remain separate reviewed release steps.


