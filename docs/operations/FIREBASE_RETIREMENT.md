# Firebase support and legacy retirement gates

For the new Otya customer app, the current [Otya Client Firebase setup](OTYA_CLIENT_FIREBASE_SETUP.md) defines the dedicated credential and naming contract. The older Firebase project names in this document are compatibility-only; do not reuse them for new customer push.

Otya Client is the customer application; Atlas Web is the staff management application; the public website is information and downloads. Business services, sessions, data, payments and recovery belong to Otya-controlled contracts. The 24 December owner decision permits Firebase Cloud Messaging as a supporting customer delivery adapter. Keep CI restricted to Firebase core and messaging; no Firebase Auth, Firestore, Firebase Storage or other business-state dependencies. The current customer app still has no Firebase SDK or verified project registration; that integration is not activated.

## Remaining legacy integrations

The legacy media/mobile contract still has Firebase App Check, FCM transport, Remote Config presentation overlays, and optional tester App Distribution. Google identity may also share the Google project; do not delete OAuth clients or assume deleting a Firebase registration is harmless. Atlas documentation records an earlier Opoint mobile integration. Confirm installed-client inventory and actual Google project usage before decommissioning anything.

- Core app config remains authoritative. Set `FIREBASE_REMOTE_CONFIG_ENABLED="false"` in the approved environment configuration to disable the public legacy Remote Config overlay and the admin Remote Config publisher. Existing environments retain compatibility if the flag is absent. Cached Firebase config is ignored in disabled mode; cache read failure no longer aborts the public config endpoint. This flag does not disable FCM, App Check, App Distribution, or other legacy clients' direct Firebase calls.
- Prefer verified signed Otya-hosted APK downloads instead of provisioning new Firebase App Distribution credentials for Otya Client. Keep old tester distribution only if an approved supported legacy release requires it.
- Keep durable Otya notifications as the source of truth. FCM is an optional delivery adapter, not an inbox or business database. Test delivery after backgrounding and termination before promising equivalent push without it.
- Keep App Check monitoring and existing authorization checks intact until installed-client migration is validated. Do not remove security protections to make a readiness check pass.

## Acceptance and rollback

1. Verify the current supported Android packages, signing identities, active install/version counts, notification delivery, and any Google sign-in dependencies in both Google projects. Do not expose credentials.
2. In isolated staging, exercise config read/save/reset, cache and Google outage behavior, login, inbox, supported legacy devices and current customer app with the flag disabled. Compare canonical config with the expected presentation and verify staff app and public site.
3. Record results and a rollback plan; re-enable the flag if supported legacy functionality is affected. Do not change legacy credentials merely to test the switch.
4. Verify signed APK downloads, independent backup/restore and live provider acceptance separately. Firebase availability is not a prerequisite for core Otya Client journeys; if push is shipped, real device acceptance is required on its approved customer registration. Legacy releases meet their own acceptance gates.
5. Remove unused integration code, IAM permissions and billing resources only after verified cutover, retention review and explicit cloud-resource retirement approval. Never delete project-wide identity or financial records as cleanup.

## Customer FCM acceptance (new retail-only decision)

- Use an independently verified Otya Client Android registration and explicitly approved staging/production setup, not the historical media registration. Configure dedicated least-privileged sending identity server-side. Do not paste service-account credentials into APKs, Git, logs or chat.
- The source-only `src/lib/customer-appwrite-transport.mjs` is the single customer push transport contract, with Appwrite managing FCM. It does not register devices, supply credentials, deliver production messages or alter authoritative notifications. The dispatcher must resolve current authorized installation records and enforce consent and revocation before calling it. The unused direct customer FCM adapter and dedicated direct-FCM credential helper are removed; legacy release push is unchanged.
- Test Android notification permission, token rotation, foreground/background behavior, reinstall, sign-out/reassignment, project mismatch, notification privacy and the no-FCM inbox path. Delivery acceptance is not customer read confirmation. Registration, credentials, dependency resolution and live acceptance remain separate steps.

