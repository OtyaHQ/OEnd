# Otya Client — Firebase Cloud Messaging setup

**Scope:** optional customer push only, not authentication, business data, analytics or a staff service. The customer app is named **Otya**, its development/source label is **Otya Client**, and it is distinct from Atlas Web. Core account and inbox flows remain independent of Firebase.

**Direct integration decision (28 December 2026):** Appwrite is not part of the Otya customer messaging topology. The existing Cloudflare runtime connects directly to the dedicated FCM HTTP v1 endpoint through the Otya server-side transport. OID remains the only account identity and session authority; EgoSMS and Resend remain direct channel providers. Do not create Appwrite sessions, callbacks, managed messaging providers, parallel credential paths or customer data stores.

## 1. Confirm the project and app registration

| Setting | Staging | Production |
| --- | --- | --- |
| Firebase display name | Not yet verified | Otya |
| Firebase project ID | Not yet verified | `otya-client-prod` (verified 28 December 2026) |
| Project number | Not yet verified | `183017965338` |
| Android app ID | Not yet verified | `1:183017965338:android:6eff43f5a283c440138ea3` |
| Android application ID in the new CI runner | `com.otya.client` | `com.otya.client` |
| Server credential name | `OTYA_CLIENT_FCM_STAGING_SERVICE_ACCOUNT_JSON` | `OTYA_CLIENT_FCM_PRODUCTION_SERVICE_ACCOUNT_JSON` |

The Firebase console confirms the production Android registration and FCM HTTP v1 is enabled. No signing SHA fingerprint was listed. The staging customer Firebase project was not verified; do not create another staging project automatically or use production credentials for sandbox messages. Google Cloud IAM service-account access was unavailable during this check. Register only the actual package and signing identity after APK verification; do not share a Firebase project or reuse legacy `otya-player`, `omyplay-otya-prod`, `opoint-otya-prod` registration/credential. Keep build-time Firebase client configuration distinct by environment. A downloaded Android `google-services.json` is client configuration, not the service-account private key; never put private server credentials in it. Do not commit client config before reviewing privacy, project identity and API-key restrictions.

## 2. Safe credential destination

1. In Google Cloud IAM for the **verified dedicated environment project**, select/create a dedicated message-sending service account. Grant only the FCM permission needed to send; the Firebase-recommended predefined role for a dedicated backend sender is Firebase Cloud Messaging API Admin (`roles/firebasecloudmessaging.admin`). Prefer a narrower approved custom role if appropriate; never grant Owner/Editor or broad Firebase Admin access. Prefer supported short-lived workload identity. If a key must be generated, handle the service-account JSON directly on the administrator device; do not send it through chat, email, or a repository.
2. Open the existing OtyaHQ [Cloudflare Secrets Store](https://dash.cloudflare.com/?to=/:account/secrets-store) and select **Create secret**. Use the exact environment-specific name in the table. Paste the complete service-account JSON into the encrypted **Value** field and select **Workers** permission scope. Do not use placeholders or upload a `google-services.json` as a service account credential.
3. Keep the production secret separate from staging. After the credential exists and the environment is verified, bind only the matching environment's secret to the authorized OEnd customer messaging runtime as a Secrets Store binding using the same variable name. Do not add an unresolved binding or enable a feature flag simply to make setup appear complete. The service-account JSON's project_id must match the reviewed project.
4. Delete the temporary downloaded key file after secure entry and validation according to the administrator's key-handling policy. Never log credential contents, copy a secret into a GitHub issue, or grant provider access to the mobile client.

The disabled-by-default customer FCM transport is in `src/lib/customer-fcm-transport.mjs`. The server-side `createCustomerFcmAccessTokenPort` in `src/lib/customer-fcm-credentials.mjs` reads only its environment-specific secret and verifies project ownership before delegating to the existing Google OAuth exchange with the single Firebase Messaging scope. A legacy FCM or App Distribution secret is not a fallback. The transport and credential port pin production to the verified `otya-client-prod` project; the Android package must be `com.otya.client`. Staging requires a separately reviewed `otya-client-...` project passed as `verifiedStagingProjectId` from trusted server configuration (never from a device or request), distinct from production. No staging project is approved by default. A matching credential alone cannot authorize an alternate project. The helper is not a deployed dispatcher, device registration or proof of delivery. The transport applies a single eight-second default deadline across credential resolution, request headers and bounded 404 error parsing; ambiguous sends do not trigger a duplicate provider fallback. Only a complete FCM UNREGISTERED response within 16 KiB is eligible for installation invalidation. Never revoke a token on a generic, oversized or timed-out error. All result states are sanitized.

## 3. Validate before activation

- Verify the configured project, APK application ID, app registration and signing fingerprint across staging and production.
- Integrate the native Firebase core/messaging client, permission and token lifecycle with authoritative Otya installation authorization; never require Firebase during startup or login.
- Bind the dedicated staging credential only after it has been installed. Validate generic inbox-refresh notifications after foreground/background/reinstall/sign-out, token rotation, invalid tokens, opt-out and project mismatch; verify the no-FCM inbox still works.
- Use staging delivery evidence and approved release checks before the production credential is bound and the feature flag enabled. Do not expose sensitive receipt/payment content in pushes.

Firebase Auth, Firestore, Storage, App Distribution, or adding analytics are not prerequisites for customer messaging. The existing media-era project/configuration remains a legacy compatibility boundary; no project, app registration, key, or provider traffic is created by this source change.
