# Resource retirement and product boundaries

Otya Client is the sole supported APK. Atlas is private staff web; the public site is informational. Otya does not issue stored value, operate a customer wallet, expose personal wallet history, or offer peer-to-peer transfers. Otya's own retail ledger, approved agency float, provider reconciliation and historical receipts remain separate and protected.

## Safe cleanup rules
- Remove obsolete builds and source through reviewed changes; Git history is the recovery reference. Do not disable the customer's APK, owner recovery or active staff access during cutover.
- Treat a deployed service binding, scheduled trigger, route, queue, backup job, external callback, release artifact, DNS record or external identity trust as a dependency. A name containing legacy or staging is not sufficient evidence of non-use.
- Inventory references in reviewed source and deployed settings, then verify traffic, provider callbacks, stored records, retention, backup exports and a restore rehearsal in an isolated environment. Record evidence in private operations records, not the public repository.
- Retire non-data resources only after approved cutover and rollback verification. Never delete a database, bucket, credential, queue, signing material or account based only on an absent public route. Historical media, identity and financial data remain protected.
- Reconcile production with source after every rollout. Keep the Omy compatibility/retirement path until its transition acceptance; never reuse its installation identity. Do not publish infrastructure identifiers, secret values or customer data.
