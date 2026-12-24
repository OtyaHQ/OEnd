# Atlas Web (OWeb compatibility name)

**Atlas Web is the authenticated browser workspace for Otya’s own company.** OWeb and OPoint are implementation and compatibility names, not separate products.

Production scope (2026-12-21): company-only via OID and active OPoint company membership. The former `customer_owned` profile is retired and rejected by runtime configuration. Do not publish tenant registration or standalone customer distributions.

It is the browser client people use to access an Opoint business installation from computers and other browser-enabled devices. Opoint remains the business application and authority; OWeb does not create a second database, ledger or set of business rules.

## One product, separate clients

- **Opoint Android** is a historical private staff-client foundation, not Otya Client or an active distributed product.
- **Atlas Web (OWeb)** is the canonical staff browser client for the same Opoint installation and versioned API.
- A native Windows/macOS/Linux Opoint desktop application is a separate deliverable and is not included in this repository.

OWeb is not the public Otya corporate website, a website builder, a public marketing portal or a shared multi-customer SaaS. The corporate website remains on its current OEnd asset route. OHub is the public developer and partner documentation repository.

## Single company-only deployment profile

`otya_ecosystem` preserves the existing Otya-operated Opoint environment using Cloudflare/D1 and OEnd/OID. The retired `customer_owned` profile is unsupported. Protect company membership and branch permissions; do not re-home existing resources without tested migration.

## Browser and session security

The intended flow is:

1. The browser opens Otya's OWeb host over HTTPS.
2. Browser JavaScript calls same-origin OWeb routes only.
3. A server-side BFF validates a host-only Secure, HttpOnly session.
4. The BFF uses the approved OEnd/OID boundary and private service binding.
5. Opoint enforces active company membership, branch scope, role and action permissions for every protected operation.

OWeb must never connect directly to the business database or payment providers. It must not store access/refresh tokens in localStorage, IndexedDB or public configuration. No Cloudflare, database, email, SMS or payment-provider credentials belong in browser code.

## Configuration

Edit `oweb.config.js`. It is public presentation/profile metadata only.

Existing Otya ecosystem profile:

```js
window.OWEB_CONFIG = Object.freeze({
  deploymentProfile: "otya_ecosystem",
  productName: "Atlas",
  tagline: "The Atlas business workspace."
});
```

Do not place API tokens, database connection strings, session identifiers, service-account keys or provider secrets in this file. Provider and API routing configuration belongs in the protected server-side BFF/Engine configuration, not the browser bundle.

## Local development

Requirements: Node.js 22 or newer.

```sh
npm run check
npm test
npm run build
python3 -m http.server 4173 -d dist
```

Open `http://localhost:4173`. The static preview serves the UI without its Worker BFF, so sign-in is unavailable on the Python preview server. Use the Wrangler dry run to validate the Worker package; do not enter real credentials into a static preview.

## Current implementation truth

The first authenticated browser/BFF milestone is implemented on the review branch:
- responsive workspace shell and deployment-profile validation;
- Cloudflare Worker with private OID and Opoint service bindings;
- email OTP with optional TOTP or recovery code;
- host-only Secure/HttpOnly session cookies, access verification, refresh handling and logout revocation;
- verified identity and company-membership display;
- allowlisted read-only BFF routes for branches, products, staff and personal assignments;
- mock-service security tests and a Wrangler dry-run build check.

The current UI confirms identity and memberships and provides scoped read-only views for branches, product catalog, staff directory and personal assignments. It does not yet provide complete inventory, sales, finance, reports or workforce operations, and it does not issue business writes.

Company staff access, business workflows and restore readiness still need production acceptance. Signed packages, upgrade/rollback, backup/restore and production custom-domain routing are also unfinished. No production Worker route or deployment is configured by this code change.

On GitHub Actions, each successful static build also creates an unsigned preview archive named `oweb-static-preview-<commit-sha>` with seven-day retention. It is a short-lived review artifact, not a signed production release or customer installer.

## Independent HTTPS rehearsal

`portable/https-host.mjs` runs the exact Atlas Web UI and BFF on Node 24
without a Cloudflare account. It also offers a separate customer-only HTTPS
listener aligned with the Android app's API allowlist. Each listener requires
a trusted TLS certificate for 127.0.0.1. Never disable certificate checks.

Create private mode-0600 JSON configs with absolute mode-0600 TLS key and
certificate paths (`keyFile`, `certFile`) and an optional `port`. Set
`mode: "atlas"` with the existing synthetic `oidOrigin` and `atlasOrigin`,
or `mode: "customer"` with the existing synthetic `gatewayOrigin`.

```sh
node apps/oweb/portable/https-host.mjs --synthetic-rehearsal /absolute/private/https.json
```

Listeners remain loopback-only. The real company membership and role gates
protect the staff management overview, branches, products, directory and
personal assignments. Customer OTP, profile, notices, refresh and logout
never route into staff or owner APIs. All Atlas writes remain disabled in
this rehearsal; no real financial or customer data may be used.
