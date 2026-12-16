# Otya Messaging & Notification Standard

**Status:** Canonical ecosystem standard  
**Owner:** OEnd / OID communications platform  
**Applies to:** Otya, Omy Play, Opoint, O, OHub and future approved products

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

## 2. Customer-facing provider boundary

Customer-facing surfaces present the Otya service, not the supplier's implementation. Website pages, sign-in and recovery screens, product settings, support guidance, transactional email, public status messages and ordinary error states must use clear Otya language. Do not expose provider names, repository or project names, worker/runtime labels, internal hostnames, API route names, raw provider errors, deployment terminology, secret/configuration names or infrastructure topology in ordinary customer copy.

Use the customer's task or outcome as the label. For example, say **Security check** rather than naming the anti-abuse supplier; say **We couldn't send your sign-in code. Try again shortly** rather than exposing the mail API or transport error; and say **Account service is temporarily unavailable** rather than blaming a hosting platform. A provider outage should be translated into a plain-language service state and actionable recovery guidance.

This is a presentation rule, not an instruction to conceal data processing or remove necessary attribution:

- Privacy notices must accurately describe data categories, purposes, recipient/provider categories, international processing and user choices. Name a provider where the law, a contract, or a direct customer-connected feature makes that disclosure necessary.
- Name a third-party service when the customer is deliberately choosing or interacting with that service as part of the product, such as **Continue with Google** or an official public-announcements channel.
- Provider-owned embedded components may display their own required attribution. Do not tamper with or obscure attribution supplied inside a third-party component; keep Otya's surrounding copy neutral.
- Engineering documentation, incident records, owner consoles and operational dashboards may use exact provider/product names where needed for diagnosis and accountability. They must remain access-controlled and must not be linked from public marketing/help pages.

Customer-visible failures must be actionable and non-sensitive. Never pass through upstream response bodies, stack traces, internal identifiers, recipient addresses, OTPs, secrets or raw exception text. Where support needs a diagnostic reference, use a short, random correlation ID that has no embedded account, provider or infrastructure details. Log the internal provider and error classification server-side with personal data and credentials redacted.

## 3. Platform ownership and target message flow

OID/OEnd own the shared communications control plane and provider credentials. Product services own the meaning and authorization of their business events. The diagram below is the target architecture, not a claim that every component has shipped: transactional Resend sends currently run synchronously through the server-side adapter, which retries transient network/time-out failures and HTTP 408, 425, 429 and 5xx responses up to three times with the same idempotency key. The signed event ingress validates and deduplicates provider events and records minimal provider metadata; it does not yet maintain a complete per-message delivery state machine or a durable outbox.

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

## 4. Channel policy

| Channel | Allowed purpose | Product boundary |
|---|---|---|
| Email / Resend | Account verification, password recovery, security alerts, staff lifecycle notices, service notices and consented product updates | Shared Otya sender; product-scoped templates and event permissions |
| SMS / EgoSMS | Opoint phone-number verification requested by an authenticated Opoint member | Opoint only; no Omy Play SMS and no generic shared-account SMS endpoint |
| App push / FCM | Time-sensitive Omy app notifications and release/service hints | Omy app and its dedicated Firebase project; payload is a hint, authoritative state comes from Omy API |
| Telegram | Public announcements, posts, product/release updates and event notices | Public broadcast only; never sign-in, account linking, OTP, MFA, recovery or private staff notification |
| In-app notices | Product workflow status, approvals, service messages and relevant operational alerts | Rendered by the owning product; message source remains attributable to Otya |

A channel being available does not authorize a product to use it. Each message category must have an explicit owner, audience, trigger, data classification and delivery policy.

## 5. Message categories, consent and preferences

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

## 6. Opoint-only SMS security contract

Phone SMS verification is an Opoint business-workspace capability. It is not an Omy Play feature, a public Otya ID sign-in method, a password-reset method or a Telegram replacement.

- Public clients use Opoint's product route: `/v1/opoint/account/phone/request` and `/v1/opoint/account/phone/verify`.
- OEnd routes the request to the private Opoint Worker. Opoint validates the Otya ID bearer token and an active company membership before forwarding the request.
- Opoint calls the private OID service-binding routes `/internal/opoint/phone/request` and `/internal/opoint/phone/verify` using the dedicated `OPOINT_PHONE_SERVICE_TOKEN`. This token is distinct from the staff-invitation token.
- OID remains the verification authority: it creates the `A1234` code, stores only a keyed digest, enforces expiry, rate limits and one-time consumption, and records delivery receipts. EgoSMS transports the message only.
- Uganda numbers use the approved `+256` format. A code expires after 10 minutes; sending is limited per account, phone and IP; verification attempts are bounded.
- Phone verification does not create an account, enable phone login or authorize phone-based password recovery. It is only an Opoint phone-verification step.
- SMS content identifies Opoint and Otya. Use a sender ID only when the exact value is approved by the provider; never assume a sender ID is approved.
- No marketing SMS or bulk SMS is part of this feature. Send only after a user-initiated Opoint verification request.
- Provider acceptance is not handset delivery. Use the authenticated delivery callback for receipt status and never treat an SMS notification as proof of business/payment completion.

The generic public OID routes `/v1/auth/phone/request` and `/v1/auth/phone/verify` are retired and must remain unavailable. Omy Play must not add phone/SMS controls, provider dependencies or SMS permissions.

## 7. Templates, content and visual identity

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

## 8. Reliability, security and observability

- Write the communication intent to a durable outbox in the same transaction as the product event where possible.
- Use idempotency keys scoped to product, event and recipient/category. A retry must not create duplicate messages.
- Use bounded retries, processing leases, dead-letter state and operational review. Never blindly retry an ambiguous SMS transport outcome.
- For email OTPs, retain only a keyed digest with a short expiry. Reuse the same idempotency key for transport retries. If the final transport result is uncertain, keep the challenge usable until expiry or a newer request replaces it; do not invalidate a code that may already be in the recipient's inbox.
- Represent ambiguous SMS delivery as `UNKNOWN`, keep the short-lived challenge verifiable if it may have been delivered, and do not retry automatically. Show the user that delivery could not be confirmed and advise them to check their phone before requesting another code.
- New-network sign-in alerts must not include a raw IP address. Use a secret-keyed network fingerprint for deduplication, localize event time for the user, and keep the alert limited to account-security actions.
- Verify Resend/EgoSMS webhook authenticity, timestamp/replay protections, event IDs and payload limits before updating receipts.
- Treat provider events as delivery evidence, not proof of the underlying account or financial action.
- Track accepted, delivered, bounced, complained, suppressed, failed, unknown and dead-letter outcomes.
- Respect provider suppression lists and user preferences. Do not retry a hard bounce, complaint or unsubscribed marketing recipient.
- **DNS posture checked 2026-12-15:** Resend reports the `otya.site` sending domain verified with sending enabled, and its DKIM/SPF records verified. Cloudflare DNS also publishes `_dmarc.otya.site` with `p=none` and an aggregate-report destination. This is monitoring-only, not enforcement. Review aggregate reports before considering `p=quarantine` or `p=reject`; do not tighten policy without confirming all legitimate senders are aligned.
- Keep recipient resolution, provider secrets and routing on the server. Store secrets only in Cloudflare Secrets Store or the approved server secret manager.
- Redact OTP values, message bodies, phone numbers, email addresses and callback tokens from logs and traces. Query-string callback tokens must be redacted.
- Do not expose delivery logs or private recipient data in public status pages, OHub, GitHub issues or Telegram broadcasts.

## 9. Required release and acceptance gates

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
