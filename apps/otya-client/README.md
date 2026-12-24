# Otya Client

The visible brand and Android launcher name are **Otya**; "Otya Client" distinguishes this customer application from the information website in engineering and support documentation. The target new Android package is `com.otya.client`, pinned in CI; confirm actual APK metadata and Firebase registration before release. See [Firebase setup](../../docs/operations/OTYA_CLIENT_FIREBASE_SETUP.md).

The customer-facing Android application. Atlas Web is the staff website; the public
Otya website provides company information, support and approved client downloads.
This source is not a staff app, owner console or replacement for the public website.

The initial client implements existing OID email OTP sign-in, authenticator/recovery
code handling, account profile, customer notices (when the gateway exposes them),
and sign-out with server revocation. Refresh tokens can persist in Android Keystore-backed storage; access tokens remain in memory. The synthetic portable runtime provides notices, receipt snapshots and a private object index; customer-scoped text record creation, opening, deletion, notice read status and cursor navigation are supported in rehearsal. The native document picker supports explicit upload and export of binary records up to 16 KiB; exports use a generic record-ID .bin name and warn that the copy leaves private storage. No payment or offline settlement is claimed. Physical-device picker behavior remains a release gate. Production customer records require separate release gates.

Build-time `OTYA_API_ORIGIN` selects an HTTPS OEnd gateway, defaulting to
`https://api.otya.site`. No arbitrary URL calls, direct database access, Atlas API,
provider SDKs or Cloudflare/AWS credentials. The client never disables TLS certificate
checks. Customer identity alone never grants staff or owner access.

Flutter 3.50.0 is pinned to match the ecosystem. CI generates an Android runner in
a temporary directory, tests the app, then builds an unsigned/debug-only APK.
No customer download may be published until dependency lock, release signing,
physical-device tests, backend integration and explicitly approved distribution
are complete. Existing retired APK endpoints are not Otya Client releases.

Expired access sessions now renew once for safe reads using the existing OID
refresh endpoint. Concurrent renewals share one request; sign-out prevents a
late response from restoring the session. Reopening the app verifies the saved refresh token with OID and clears rejected sessions. Physical-device Keystore testing, release signing and production customer API activation remain separate gates. The private HTTPS rehearsal uses the same
versioned routes and validates certificates; it does not publish an APK.
