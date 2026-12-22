# Otya policy and release notification controls

## Existing behavior and operator decisions

- The public Terms of Service, Privacy Policy and account deletion instructions are accessible before authentication. Registration requires explicit policy acceptance/acknowledgement, separately from optional product communications.
- OID is the authority for the deployed policy versions and the account's recorded acceptance history. Space reads the authenticated account's consent record, and displays a review notice when either required version has changed or is missing. It never acknowledges a policy automatically or changes marketing consent. Account security, data rights and recovery remain accessible.
- Omy Play's existing release workflow submits an update push notification and reserves its Telegram announcement once. The account notices screen reads the latest public release metadata; the release description is not sent in a device-notification body.
- A routine engineering deployment, a prospective policy draft and a change to user-facing service conditions are different events. Do not send an ordinary release announcement before a real published release exists. Do not advertise an unapproved legal change or treat a technical deployment as a new policy version.

## Material policy publication checklist

1. Confirm the actual operator, the approved policy wording, applicable notice obligations, effective date, contact and user rights. Preserve the previous version and its source revision. Review privacy-related changes with the responsible legal/privacy owner.
2. Review the old and new text. For a new policy version, update the actual respective document date, the matching browser registration version and the OID version; update the legal-consent contract fixture. Do not change the version merely to redesign a page or fix a link. Never change the meaning of a policy while silently keeping the old version.
3. Verify public policy links work on the main site and from Space. Validate OID and OEnd together; check old-version and already-current accounts, isolated account history, explicit review, repeated submission, stale-version conflicts and unchanged optional marketing preference.
4. Prepare the user-facing notice with a clear summary, effective date, official policy links and support contact. Obtain operator approval of the final copy, audience and channels. Send important service notices separately from optional product marketing; check eligibility and documented communication basis. Do not attach customer lists to public workflow artifacts or logs.
5. Publish the approved legal version. Verify the current signed-in Space notice and record its evidence. Check the release/notification receipt, delivery failures and support follow-up. Do not mark messages as delivered based solely on provider acceptance.
6. Marketing messages require the user's independent opt-in and a working unsubscribe flow. Acknowledging legal policies must never enable marketing. Real payment providers remain disabled until separate authorization and verification.

## Email campaign boundary

Resend transactional OTP/security messages already exist; a provider-verified domain or an existing service-notice template is not proof of a deployed bulk policy-mail pipeline. This change implements the authenticated version-aware account notice and idempotent acknowledgement, not an automatic email blast. A future material-policy email distribution must have a reviewed, versioned notice, approved audience, durable per-recipient idempotency, suppression handling, throttled retry, delivery evidence and cancellation controls. Do not broadcast a test or expose account addresses to CI logs. A normal software release can use existing release-channel delivery after verification.
