# Host-only browser sessions and same-origin request boundary

**Status:** source change in review; not yet deployed. This document describes the required session model for Otya browser applications.

## One OID account, separate host sessions

OID remains the single person/account authority across Omy, OPoint and Otya Space. A user may use the same account and public Otya ID across all products, but an authenticated browser session is scoped to the exact web host on which it was created.

A session cookie issued by `otya.site` must not be sent to `space.otya.site`, `docs.otya.site` or another sibling host. Users may need to authenticate separately when moving between web hosts; this does not create a second OID account. Native clients continue to use their platform secure token store and the OID bearer-token API.

## Cookie requirements

- Access cookie: `__Host-otya_access`.
- Refresh cookie: `__Host-otya_refresh`.
- Elevated administrator session: `__Host-otya_admin_session`.
- Every active cookie uses `Secure`, `HttpOnly`, `Path=/`, an explicit `SameSite` policy and no `Domain` attribute.
- The `__Host-` prefix requires HTTPS, `Path=/` and no `Domain`; browsers reject cookies which violate those rules.
- The old `__Secure-otya_access` and `__Secure-otya_refresh` cookies with `Domain=.otya.site` are expired by the account and OPoint browser BFF responses. Their values are never read by the new session implementation.
- The previous host-only `otya_admin_session` cookie is no longer accepted; users must complete the elevated MFA flow again to obtain the new `__Host-otya_admin_session`.

## Same-origin browser checks

The account-session and OPoint BFFs, along with administrator session routes, validate the exact request origin before processing browser session actions.

- State-changing browser requests require an exact `Origin` match with the request URL origin.
- When `Sec-Fetch-Site` is present, only `same-origin` (and safe direct navigation `none`) is accepted; `same-site` is not sufficient because sibling subdomains are not trusted.
- Mutations with a missing `Origin`, a sibling-subdomain origin, or a cross-site origin are rejected before service bindings are called.
- Unsupported methods are rejected.
- Responses remain `no-store` and include `nosniff` where session data is returned.

The origin check is not a replacement for product authorization. OID authenticates the person; OPoint still checks company membership, branch scope, role and action permissions.

## One-time transition

After the new Worker version is deployed, existing browser sessions using domain-wide cookies will no longer authenticate. The BFF expires those old cookies and the user signs in again on each web host. Do not keep accepting a broad-domain cookie as a fallback: that would preserve the sibling-host session exposure.

Before deployment, run the account, OPoint and administrator browser tests in staging, verify login/refresh/logout/MFA flows on every host, inspect all `Set-Cookie` headers, and test that an attacker-controlled sibling subdomain cannot read or perform authenticated actions. Prepare a rollback that does not re-enable broad-domain cookies; the safe rollback is to the previous release only while the old session behavior is treated as a known security exception and deployment authorization is explicit.

## Deployment status

The change is a source-only review until tests and CodeQL complete and a separate release is explicitly authorized. It does not activate OPoint browser login, attach domains, change DNS, or provision staging. The OPoint browser portal remains gated on the host-only BFF and isolated staging acceptance criteria.
