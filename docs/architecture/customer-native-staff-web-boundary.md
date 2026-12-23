# Customer native / staff web boundary

Approved architecture: Otya Client is the only new Android APK. Atlas is the only staff operational dashboard (web only); the public website provides information, support and verified release distribution, never customer sign-in. OID is a shared identity backend, not a second customer dashboard. OPoint holds authoritative staff membership; no tenant creation or customer-to-staff promotion is implied by a valid OID or by sharing an email address.

This draft removes website account navigation and gates both legacy OEnd browser session handlers on verified owner or live staff membership, with no registration through the browser proxy. A denied newly issued browser refresh token is revoked best-effort. Native bearer authentication remains available. Existing legacy Omy Play access, records, public deletion-by-support and owner/MCP routes are retained. Browser account and owner functions remain compatibility surfaces while Atlas integration is validated; do not publish them as a second dashboard.

## Release blockers
- Verify the existing owner and staff login with current OPoint memberships; test reinstatement, revoked membership, service outages and email change/recovery before rollout. The verified-email policy may affect staff with unverified email, and member lookup failure denies web access.
- Move legacy account-management, owner step-up and MCP consent entry points into the private Atlas experience or keep them isolated as non-dashboard identity actions; do not remove the old routes until recovery and OAuth are verified.
- Native account registration, secure session persistence/refresh, account recovery, customer profile, privacy/deletion and device testing must land before switching the user-facing account flow in production.
- Confirm public website has no other customer sign-in links (including old content and redirects); prevent browser registration or Google provisioning from generating unwanted new identities before cutover. Audit direct APIs independently; hiding a navigation link does not enforce authorization.
- Deploy app/API and site policy as a coordinated release after verified APK signature/distribution, data retention and pre-release staging tests. No account or production migration is performed by this draft.
