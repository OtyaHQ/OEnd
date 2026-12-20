# Isolated OWeb acceptance

Existing Cloudflare inventory was checked on 20 December 2026: `oid-staging` and `opoint-api-staging` exist, have their own database bindings, and the Opoint API binds to OID staging. They must remain separate from production. The new `wrangler.staging.toml` uses exactly those service names and configures no public route, workers.dev hostname or preview URLs.

Local and CI validation: `npm run check && npm test && npm run build`; dry-run both Wrangler manifests. A successful dry-run checks packaging, not live sign-in. No Worker deployment, route, account, D1 migration or secret change is performed by this change.

Before exposing a staging hostname, verify its access policy, confirm the staging identity and test data are isolated, and obtain approved deployment authorization. Test with synthetic users only: valid/invalid OTP and MFA, refresh and transient errors, logout/revocation, company membership and suspended staff, branch-limited access, allowlisted read routes, and rejection of cross-origin state changes. Do not point staging at the production identity or ledger; no financial writes are permitted.

Production cutover requires the complete authenticated staged journey, security sign-off, validated rollback and live post-deployment verification.
