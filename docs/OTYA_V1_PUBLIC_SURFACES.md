# Otya V1 public and private surface contract

Status: canonical scope for V1 stabilization (2026-12-31). This document defines
intended release boundaries, not proof that a feature has been deployed or
certified. Verify actual availability against the current release evidence.

## 1. Public information website — https://otya.site

Otya is the public brand. OtyaHQ is the developer/organization identity.
Use the approved Otya master brand assets and consistent accessible design.
The site explains the physical shop, services, customer application
availability, company/operator information and support. It is **information
only**: no online store, customer authentication, account workspace, private
staff link, wallet, or transaction initiation on the website.

Primary customer navigation: Otya app, Otya shop, Company, Support.
Additional informational resources (Developers, Journal, Docs, Status,
Privacy, Terms, account deletion/contact information) are available when
appropriate. The public site must not publish private service names, routes,
hostnames, database details, staff access procedures or unfinished product
claims. Maintain canonical URLs, readable mobile layout, keyboard navigation,
and useful empty/error states. Keep public indexing limited to appropriate
information pages; never treat a robots rule as authorization.

## 2. Otya customer application

The customer-facing application is separate from the public website and
the private staff workspace. Customer sign-in and verified ownership of
their own records belong in the application. Display release availability
truthfully: no download button without a verified signed release. Purchases,
receipts, messages and other customer features must be individually connected,
authorized and tested before being presented as available. Do not expose staff
roles, inventory control, provider credentials, company balances or another
customer's records. No in-house wallet or payment-processing platform.

## 3. Atlas — private staff workspace

Atlas is the one company-operated retail and agency operations workspace,
not a service sold to unrelated companies. It is a distinct, access-controlled
web origin, with an isolated staging deployment using the same application
source as production. No public website or customer app link to Atlas.
Management gives each employee the private entry address through the company's
onboarding process, verifies their identity, assigns their branch and work
role, and activates or suspends the individual account as appropriate.
Invitations are not the normal employment onboarding mechanism.

Use OID for identity, and the authoritative Atlas API for active membership,
branch, role, and business authorization. Server-side authorization must be
enforced on every read and mutation, independent of displayed menu items.
Do not share credentials between staff, leak secrets into frontend bundles,
or connect a browser directly to a database. Keep staging synthetic and
isolated; no production business data or credentials in staging.
Provider transactions are handled through approved external provider
channels; Atlas records and reconciles business operations. Do not turn Atlas
into a payment switch or independent wallet.

## 4. Infrastructure and release ownership

OEnd is the backend/edge integration layer; OID is the identity service.
Prefer existing Cloudflare infrastructure and canonical GitHub repositories.
Do not add a service, database, repository, duplicate dashboard, alternate
identity stack or external vendor without a verified unmet requirement.
Keep historical compatibility identifiers until dependencies, data recovery,
and rollback are proven; they must not dictate customer-facing naming.

The existing public website, private Atlas workspace and customer app have
separate trust boundaries. Shared typography, brand mark and accessibility
do not imply shared login cookies, broad access, or shared environment data.

## 5. Release acceptance

- Verify the public information site on mobile and desktop, navigation,
  canonical metadata, support links, and absence of private staff access.
- Verify the real customer application's signed release, sign-in,
  authorization, account-linked receipts, and privacy controls when enabled.
- Verify the live Atlas staging owner and staff journeys (including denial,
  session expiry, revocation, branch permissions and business workflows)
  before production promotion. Deploy only the tested revision, using
  distinct private production dependencies and verified backup/recovery gates.
- Never claim full recovery from a checksum or local SQL rehearsal alone;
  record application-level restore and reconciliation evidence separately.
- Use real test and deployment results. No invented user count, legal
  registration status, provider agreements, release availability or metrics.
- Preserve historical records and current business data. Disable or retire
  legacy paths only after evidence of non-use, migration and rollback.

Privacy, terms and company/operator statements must describe actual
services and legal status. The public site must never imply that the company
is incorporated or licensed without verified evidence. Keep security reporting
and assistance links usable without exposing privileged implementation details.
