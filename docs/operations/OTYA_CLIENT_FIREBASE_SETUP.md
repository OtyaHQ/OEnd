# Otya Client — Firebase Cloud Messaging setup

**Scope:** optional customer push only, not authentication, business data, analytics or a staff service. The customer app is named **Otya**, its development/source label is **Otya Client**, and it is distinct from Atlas Web. Core account and inbox flows remain independent of Firebase.

## 1. Confirm the project and app registration

| Setting | Staging | Production |
| --- | --- | --- |
| Suggested Firebase display name | Otya Client — Staging | Otya Client — Production |
| Suggested project ID (verify availability) | `otya-client-staging` | `otya-client-prod` |
| Android application ID in the new CI runner | `com.otya.client` | `com.otya.client` |
| Credential destination | Staging Appwrite FCM provider | Production Appwrite FCM provider |

The project IDs are proposals until verified in Firebase Console. Register only the actual package and signing identity after APK verification; do not share a Firebase project or reuse legacy `otya-player`, `omyplay-otya-prod`, `opoint-otya-prod` registration/credential. Keep build-time Firebase client configuration distinct by environment. A downloaded Android `google-services.json` is client configuration, not the service-account private key; never put private server credentials in it. Do not commit client config before reviewing privacy, project identity and API-key restrictions.

## 2. Safe credential destination

**Appwrite-managed delivery is the single customer push path.** See the [Otya Appwrite integration](OTYA_APPWRITE_INTEGRATION.md). Do not create a direct-FCM Cloudflare key or a competing push transport.

1. In Google Cloud IAM for the verified dedicated environment project, select a dedicated message-sending service account. Grant only the FCM permission needed to send (the Firebase-recommended predefined role is Firebase Cloud Messaging API Admin, `roles/firebasecloudmessaging.admin`). Never grant Owner or Editor.
2. In the matching Appwrite project, open Messaging → Providers → Otya Firebase Push. Enter the complete dedicated service-account JSON in the provider's private credential field. Keep the provider disabled until that environment is tested. Do not send the key through chat, email, GitHub, or a mobile application.
3. Verify the credential project ID against the reviewed registration, keep staging and production separate, and remove the temporary downloaded key file according to the administrator's key-handling policy.
4. OEnd uses only the scoped Appwrite messaging API key. Firebase's public Android configuration is not the private service-account key. Keep legacy Google OAuth, Remote Config, App Check and release push separate until their own retirement gates pass.

## 3. Validate before activation

- Verify the configured project, APK application ID, app registration and signing fingerprint across staging and production.
- Integrate the native Firebase core/messaging client, permission and token lifecycle with authoritative Otya installation authorization; never require Firebase during startup or login.
- Validate the staging Appwrite provider only after its credential has been installed. Validate generic inbox-refresh notifications after foreground/background/reinstall/sign-out, token rotation, invalid tokens, opt-out and project mismatch; verify the no-FCM inbox still works.
- Use staging delivery evidence and approved release checks before the production Appwrite provider is enabled and the feature flag enabled. Do not expose sensitive receipt/payment content in pushes.

Firebase Auth, Firestore, Storage, App Distribution, or adding analytics are not prerequisites for customer messaging. The existing media-era project/configuration remains a legacy compatibility boundary; no project, app registration, key, or provider traffic is created by this source change.

