# Otya Android release candidate

Package: `com.otya.client`. This is unrelated to the O AI app, retired media app, and private Atlas Web.

1. Provision a **new**, permanent release signing key in an owner-controlled secure key-management environment; use a PKCS12 keystore with a strong random password. Retain a separate encrypted recovery copy with documented custody. Never put the key or passwords in source, chat, artifacts, or a shared drive. Do not reuse NEXT/O/Omy signing secrets.
2. In the repository's protected `otya-client-release` GitHub Actions environment, restrict deployment branches to main and configure owner review where available. Store the following as environment secrets:
   - `OTYA_CLIENT_KEYSTORE_BASE64` (base64 encoding of the dedicated encrypted PKCS12)
   - `OTYA_CLIENT_KEY_ALIAS`
   - `OTYA_CLIENT_KEY_PASSWORD`
   - `OTYA_CLIENT_STORE_PASSWORD`
3. Record the independently verified public certificate SHA-256 as environment variable `OTYA_CLIENT_SIGNING_CERT_SHA256`. Confirm that certificate's package/SHA registration in Firebase only where used by the new app. Do not rotate the key casually; installed Android updates depend on signer continuity.
4. After reviewing the main commit and confirming environment protections, manually dispatch **Otya Client signed Android candidate** from main with confirmation `BUILD-SIGNED-CANDIDATE`.
5. The job checks the committed lock, tests, builds a release variant, signs with the dedicated keystore and verifies the exact expected certificate, a single signer, the Android package, and absence of debug metadata. It reports public certificate and APK checksums. Public repository runs retain **no APK artifact**. Private repositories can retain a three-day candidate; this does not itself authorize public distribution.
6. Arrange an access-controlled candidate delivery channel before running an owner install. Verify checksum and certificate, install on the owner's physical phone, test production-bound identity sign-in, cancellation, session expiration and sign-out, and verify customer boundaries. Use a dedicated authorized customer acceptance identity; no staff or production business records in staging. Confirm Android Keystore storage, document picker, upload/export and network error handling; do not activate gated customer records without backend verification.
7. Only publish after explicit release approval and an approved distribution channel. Do not publish a debug APK, expired synthetic rehearsal artifact, or an APK signed by an unrelated product's key.

No credentials are provisioned by this document or the workflow. A successful signature check does not establish physical-device, Firebase, delivery, or production customer feature readiness.
