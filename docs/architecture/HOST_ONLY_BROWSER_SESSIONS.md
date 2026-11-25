# Host-only browser sessions and same-origin request boundary

**Status:** source change in review; not yet deployed.

## One OID account, separate host sessions

OID remains the single person/account authority across Omy, Opoint and Otya Space. A user may use the same account and public Otya ID across products, but an authenticated browser session is scoped to the exact web host on which it was created.

A session cookie issued by `otya.site` must not be sent to `space.otya.site`, `docs.otya.site` or another sibling host. Users may need to authenticate separately when moving between web hosts; this does not create a second OID account. Native clients continue to use their platform secure token store and the OID bearer-token API.

## Cookie requirements

- Access cookie: `__Host-otya_access`.
- Refresh cookie: `__Host-otya_refresh`.
- Elevated administrator session: `__Host-otya_admin_session`.
- Active cookies use `Secure`, `HttpOnly`, `Path=/`, an explicit `SameSite` policy and no `Domain` attribute.
- The `__Host-` prefix requires HTTPS, `Path=/` and no `Domain`; browsers reject cookies that violate those rules.
- The old `__Secure-otya_access` and `__Secure-otya_refresh` cookies with `Domain=.otya.site` are expired by account and Opoint browser BFF responses. Their values are never read by the new session implementation.
- The previous host-only `otya_admin_session` cookie is no longer accepted. Users must complete elevated MFA again to obtain the new `__Host-otya_admin_session`.

## Same-origin browser checks

Account-session, Opoint BFF and administrator session routes validate the exact request origin before processing browser session actions.

- State-changing browser requests require an exact `Origin` match with the request URL origin.
- When `Sec-Fetch-Site` is present, only `same-origin` and safe direct navigation `none` are accepted. `same-site` is not sufficient because sibling subdomains are not trusted.
- Mutations with a missing `Origin`, sibling-subdomain origin or cross-site origin are rejected before service bindings are called.
- Unsupported methods are rejected.

The origin check does not replace product authorization. OID authenticates the person; Opoint still checks company membership, branch scope, role and action permissions.

## One-time transition and rollout gate

After deployment, existing browser sessions using domain-wide cookies will no longer authenticate. The BFF expires those old cookies and the user signs in again on each web host. The old cookies are not accepted as a fallback.

Before production deployment, run account, Opoint and administrator browser tests in staging; verify login, refresh, logout and MFA on every host; inspect all `Set-Cookie` headers; and test that an attacker-controlled sibling subdomain cannot read or perform authenticated actions. Prepare a rollback that does not re-enable broad-domain cookies. The Opoint browser portal remains gated on host-only BFF and isolated staging acceptance criteria.
