# Otya Client — initial Android foundation

This is the only new Android application product in the ecosystem. Atlas is private web-only. O is an owner-only web capability, not a customer feature.

The initial customer experience fetches a real public service directory from `https://api.otya.site/v1/client/overview`, shared with OEnd's shop page. Account and support links open the existing secure browser surfaces. The app never receives company data, provider credentials, owner grants or raw identity tokens. No online payments or live stock claims are made.

**Not a released app.** The proposed package ID `com.otya.client` is distinct from the retained Atlas, owner and media packages; verify its ownership before signing. CI generates a temporary Android runner, analyzes and tests source, and builds a validation-only debug APK, with no upload or publication. The first CI resolution must be reviewed and a generated dependency lockfile committed before a signed release. Branding, onboarding, native authenticated customer requests, receipts, service status, accessibility/device acceptance and immutable signed release metadata remain release gates. No old media bucket, package or download alias is reused.
