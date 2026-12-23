# Otya company operating-system readiness

**Assessment date:** 24 November 2026  
**Purpose:** Distinguish software readiness from legal, financial, people, customer and governance readiness.  
**Scope:** Otya Holdings / Otya brand, Otya Account (OID), OEnd, Opoint, Omy, O, OWeb and the internal Otya HQ operating environment.

## Executive assessment

Otya has a functioning technical foundation and product-specific operating components, but the ecosystem must not be described as a fully operational incorporated company until the external legal, tax, privacy, banking and governance evidence is confirmed.

The current public privacy policy states that the parent company is still an intended entity whose URSB registration is in progress, and that services are presently operated or contracted in an individual capacity. Treat that as the published disclosure to reconcile against current legal documents before changing the public representation. Do not transfer contracts, provider accounts or customer-data controller responsibilities merely by changing a brand name in code.

The software roadmap is not a substitute for professional legal, tax, accounting or HR advice. All legal deadlines and thresholds below must be checked against the live regulator portal and a qualified Uganda-based adviser before filing or making a commercial decision.

## 1. Company formation and governance

Status: **External evidence required; do not assume complete.**

- Confirm whether Otya Holdings Limited has actually been incorporated. Obtain the URSB certificate, registration number, approved company name, memorandum and articles, registered office and current company status.
- Confirm share capital, shareholders, share classes, director appointments, company secretary requirements, beneficial owners and the ownership/control records. Keep the statutory registers current.
- Maintain board/shareholder resolutions, director consents, conflict-of-interest declarations, delegated-authority matrix, approval limits and a register of material decisions.
- File annual returns and other statutory changes on the applicable timetable. Assign named responsibility and reminders; a code workflow cannot certify that a filing was accepted by URSB.
- Document ownership and assignment of the Otya brand, software source, designs, domains, trademarks, product names, customer contracts and other intellectual property to the correct legal entity. Confirm third-party/open-source licences and contractor IP assignments.
- After incorporation and formal provider approval, review transfer/novation of provider contracts and ownership of bank, Cloudflare, GitHub, Resend, Firebase, domain and other vendor accounts. Do not move accounts or data without understanding each provider's KYC and transfer rules.
- Maintain a corporate records vault with access controls, version history, expiry dates and renewal reminders.

Regulator reference: URSB business registration services explain the legal identity and registration purpose: https://ursb.go.ug/services/business-registration/. The URSB Companies (Amendment) Act 2022 and Companies (Beneficial Owners) Regulations 2023 set the beneficial-owner register framework: https://ursb.go.ug/storage/publications/downloads/act-no-16-of-2022-1669884299.pdf and https://ursb.go.ug/storage/publications/downloads/companies-beneficial-owner-regulations-2022-1676022079.pdf. URSB's public notice states that notice of creating a beneficial-owner register is to be filed within 14 days: https://ursb.go.ug/storage/publications/downloads/public-notice-on-continued-filing-of-beneficial-ownership-information-1678173481.pdf.

## 2. Tax, accounting and treasury

Status: **External evidence and operational process required.**

- Confirm the correct taxpayer, URA TIN, Business Registration Number linkage, tax profile and financial year after the legal entity is confirmed.
- Create a proper chart of accounts and double-entry bookkeeping for income, expenses, assets, liabilities, payroll, taxes, customer balances, supplier balances and product revenue.
- Establish an operating bank account in the correct legal name, authorised signatories, maker-checker controls, payment approval limits and monthly bank reconciliation.
- Maintain budgets, cash-flow forecasts, runway reporting, expense claims, procurement approvals, fixed-asset register, inventory controls, customer invoicing, receipts, refunds and supplier payment records.
- Separate company money from founder/personal money. Record founder loans, capital contributions, reimbursements and related-party transactions formally.
- Build a monthly close checklist: reconcile banks, mobile-money/payment-provider settlements, receivables, payables, payroll, inventory, tax ledgers and revenue; review exceptions; lock the period; retain evidence.
- Create a tax calendar with an accountable owner, preparer and reviewer. Determine corporate income tax, PAYE, withholding tax, VAT and EFRIS obligations based on entity form, actual activity and current thresholds. Do not assume every tax applies in every circumstance.
- Reconcile payment-provider transactions to internal records and customer receipts. Never let a notification or webhook alone become proof that money was received or a financial ledger entry is valid.

Current regulator references:
- URA's 2026 notice says the annual VAT-registration threshold increased to UGX 300 million effective 1 July 2026: https://ura.go.ug/en/revised-value-added-tax-registration-threshold/. URA also describes the rolling three-month threshold and other VAT requirements: https://ura.go.ug/en/value-added-tax-vat/.
- URA guidance states PAYE returns and tax due are generally filed/remitted by the 15th of the following month and explains other applicable obligations: https://ura.go.ug/en/ask-ura-commissioner-general-41/ and https://ura.go.ug/en/ask-ura-commissioner-general-42/.
- Have a qualified tax adviser confirm applicability, current amendments, exemptions, thresholds and filing dates for Otya's actual activities.

## 3. Data protection, privacy and legal compliance

Status: **Urgent external verification required.**

- Verify whether the actual data controller, data processor and/or data collector for each Otya service is registered with Uganda's Personal Data Protection Office (PDPO), and retain the certificate and renewal evidence.
- Confirm whether Otya is acting as controller, processor or both for each data flow. The account provider, Opoint, Omy, O, support, analytics, crash reports, email and cloud providers may have different roles.
- Maintain a processing register: data categories, purpose, legal basis, data subjects, recipients, retention, locations, cross-border transfers and deletion method.
- Appoint a responsible privacy lead/DPO where required, establish a privacy inbox and complaint workflow, and train staff on handling requests and incidents.
- Implement data-subject request handling for access, correction, objection/withdrawal, export, restriction and deletion, with identity verification, deadlines, audit trails and exception handling.
- Complete vendor data-processing agreements, subprocessors register, transfer assessments and minimum-security reviews before production data is shared.
- Maintain data-retention schedules, legal holds, deletion evidence, backup expiry and account-deletion verification.
- Maintain a breach-response process that preserves evidence, assesses affected data and records regulator/data-subject notifications where required.
- Review privacy notices, terms, cookie/analytics disclosures, children/minor treatment, marketing consent, email unsubscribe handling and product-specific permissions before each material feature launch.
- The product email architecture must keep essential service/security/account messages separate from optional marketing/release campaigns. Marketing consent must default to off, be recorded, be reversible and be rechecked before each send.

**Time-sensitive PDPO item:** the PDPO knowledge centre states that registered data controllers, collectors and processors were required to submit their Annual Data Protection and Privacy Compliance Report by **23 November 2026**. As at this assessment date, that date has passed. Verify whether the correct Otya operator was registered and whether the filing was submitted; if not, contact PDPO and Uganda counsel immediately to determine corrective steps. Sources: https://pdpo.go.ug/knowledge-center and https://pdpo.go.ug/media/2024/01/Guidance-Note-on-Completion-of-the-Annual-DPP-Compliance-Report.pdf. PDPO's portal states organisations collecting or processing personal data must register and obtain a certificate: https://pdpo.go.ug/.

## 4. People, HR and workplace operations

Status: **Design and policy work required before staff scale.**

- Build a group-wide employee lifecycle: headcount plan, requisition, role description, recruitment, reference checks where appropriate, offer, contract, probation, performance, leave, payroll, training, disciplinary process, grievance process, offboarding and asset return.
- Maintain accurate employee and contractor records with access limited to authorised HR/management staff.
- Define employee, contractor, consultant, intern, volunteer and Opoint shop-worker distinctions. Opoint company membership and a company employment relationship are not the same thing.
- Establish a staff handbook and policies for conduct, confidentiality, IP, acceptable use, remote work, leave, attendance, expenses, anti-harassment, safeguarding, conflicts, disciplinary matters, whistleblowing and health and safety.
- Implement role-based access, least privilege, approvals, separation of duties and immediate access revocation on exit or role change.
- Maintain payroll records, payslips, leave balances, timesheets where relevant and statutory deductions.
- Check employment contracts, working-time, leave, wage, safety and NSSF duties with a qualified adviser. NSSF states the employer contribution is 10% and employee contribution is 5% of gross monthly wage, subject to the applicable rules: https://www.nssfug.org/about-us/mission/. The NSSF Act states employers must register as contributing employers: https://www.nssfug.org/site/assets/files/1501/nssf_act_cap_230.pdf.
- The internal Otya HQ system should support HR records and workflows without exposing private employee information to product workspaces or ordinary managers.

## 5. Products, commercial model and customer operations

Status: **Several product-specific foundations exist; commercial lifecycle is not yet complete.**

- Maintain a central product catalogue and a clear owner for every product, service, feature, price, terms, support channel and release.
- Define the account-pack/plan model before creating customer-facing account-pack notices. A real model needs plan codes, price and currency, billing interval, trial rules, product entitlements, seat/device limits, usage limits, renewal, expiry, grace period, cancellation, upgrade/downgrade, refunds, taxes and entitlement history.
- Do not invent Opoint prices, bundles or benefits. The live OPoint production schema audited on 24 November 2026 contained company, branch, staff, operational, inventory/transaction and invitation concepts, but no subscription/plan-pack or entitlement model was identified. Treat account-pack billing messages as blocked until a commercial product definition, ledger ownership and entitlement engine are approved and implemented.
- Opoint should send transactional notices for invitation accepted, membership activated, suspended, resumed and revoked. The recipient must be resolved from the verified Otya account identity; never accept an arbitrary recipient address from an internal caller. Use a durable outbox, retries, idempotency, delivery state and audit evidence.
- Omy release/update emails are optional product communications and must only reach verified users who opted in. Keep local playback functional without requiring a paid plan or cloud account. Update checks, app release records, device registration and email campaigns must remain distinct states.
- Build customer support operations: ticket ID, contact history, issue category, priority, SLA, escalation, resolution, satisfaction and complaint reporting. Connect account and product context only where access is authorised.
- Publish service status, planned maintenance, incident updates, release notes, support articles, product terms and refund/cancellation instructions.
- Build customer feedback and product analytics around minimised, disclosed data. Keep usage analytics out of sensitive account/financial decisions unless reviewed and authorised.
- Maintain a CRM with prospect, customer, partner, opportunity, proposal, contract, onboarding, renewal and churn stages. Record consent and communication preferences.

## 6. Governance, security and operational resilience

Status: **Technical foundations exist; enterprise operating controls and evidence need completion.**

- Maintain an enterprise risk register with owner, likelihood, impact, mitigation, review date and accepted residual risk.
- Maintain a policy register with document owner, approver, version, effective date, review date and staff acknowledgement.
- Use an approval matrix for money movement, production deployment, data exports, account recovery, privileged access, procurement, hiring, contract signature and public announcements.
- Require MFA/step-up verification for privileged actions; keep Telegram for public announcements and updates only, never login, OTP, MFA or recovery.
- Separate production, staging and test credentials and data. Use provider sandboxes for testing; production changes need explicit validation, release approval and rollback plans.
- Keep secrets server-side in managed secret stores, rotate them, inventory who can access them, and remove stale credentials. Avoid sharing a single broad credential across unrelated services.
- Maintain vulnerability management, dependency updates, code review, branch protections, security scanning, SBOM/dependency inventory and incident reporting.
- Define service-level objectives, availability/error budgets, alert ownership, on-call escalation, incident commander, communications lead, customer update procedure and post-incident review.
- Back up databases and critical objects, monitor backup health, perform restore tests, document RPO/RTO targets, and test disaster recovery rather than counting successful backup jobs alone.
- Maintain a supplier register with criticality, owner, contract, renewal date, data access, outage dependency, security assessment and exit plan.
- Ensure that audit logs are tamper-resistant and do not contain passwords, OTPs, API keys, full payment details or unnecessary personal data.

## 7. Internal Otya HQ operating system

Otya HQ should become the internal company control plane, separate from customer-facing Otya products. Build the following modules around the correct source-of-truth services:

1. **Company & governance:** entities, directors, shareholders, resolutions, statutory filings, ownership register, contracts, approvals and policy acknowledgement.
2. **People & access:** recruitment, employee directory, contracts, onboarding, roles, leave, performance, training, offboarding and access reviews.
3. **Finance & procurement:** budgets, purchase requests, vendor approvals, invoices, expense claims, payment approvals, asset register, reconciliation and tax calendar.
4. **Legal & compliance:** obligations register, evidence vault, privacy requests, consent records, vendor agreements, licence register, audits and renewal reminders.
5. **Sales & customer success:** CRM, pipeline, proposals, contracts, customer onboarding, support cases, renewals, feedback and escalations.
6. **Product & engineering operations:** product catalogue, roadmap, change approvals, deployments, feature flags, release notes, incidents, service status and engineering ownership.
7. **Risk & security:** risk register, access review, security incidents, vulnerability findings, backup/restore evidence and business continuity tests.
8. **Executive dashboard:** cash, revenue, spend, runway, hiring, customer health, product usage, reliability, risk and compliance deadlines with source-linked metrics.

Each module needs clear ownership, permissions, event history, retention, approval rules, export controls and audit evidence. Do not centralise all raw product/customer data into one unrestricted database. Keep authoritative financial, identity, employee and product data in their owning bounded services, and let HQ read authorised summaries through explicit service APIs.

## 8. Verified technical facts as of 24 November 2026

- OID is the shared account/identity authority and owns the Resend credential. Resend reports the Otya sending domain verified, published branded templates and configured delivery-event webhook.
- OPoint staff invitations already call OID over a private service binding. The lifecycle email work is under draft PR review and must pass CI before merge/deploy.
- A separate OID/OEnd draft PR adds the Omy product-update campaign/outbox flow. It has not been deployed or applied to production D1. Release/update emails must remain opt-in.
- The live OID database had three users at audit time and only a small Otya product-usage cohort. No consent table or events were present at the time of the read-only audit; the new migration is intended to create a default-off consent ledger.
- The live Omy database had no registered active devices or published releases at audit time. Do not infer customer reach or successful delivery from the existence of code or a workflow.
- The live OPoint notification/device/delivery tables had no records at audit time. The product's invitation and notification infrastructure exists, but there was no production delivery history to demonstrate customer use.
- No OPoint plan-pack or subscription/entitlement tables were identified in the live schema audit.
- Existing connected email/OTP contract and templates are based on the current A1234 style; keep this as the canonical code format across website, app, templates, help text and tests.
- Telegram remains a public announcements, release-post, event and update channel; it is not an authentication or OTP provider.

## 9. Prioritised readiness gates

### Gate 0 — Must be verified before claiming the company is formally established
- [ ] Confirm URSB incorporation status and the exact legal entity operating each service.
- [ ] Confirm company ownership, directors, beneficial-owner register and required filings.
- [ ] Confirm URA registration, TIN/BRN linkage, bank account and applicable tax calendar.
- [ ] Confirm PDPO registration/certificate and urgently verify the 23 November 2026 annual-report filing position.
- [ ] Confirm all customer/provider contracts name the correct legal party and that IP ownership is documented.

### Gate 1 — Must be in place before hiring and processing at scale
- [ ] Employment and contractor agreements, staff handbook, payroll and leave process.
- [ ] NSSF/PAYE workflows and health-and-safety arrangements where applicable.
- [ ] Privacy register, retention schedule, data-subject request and breach processes.
- [ ] Finance policies, approval matrix, bookkeeping, reconciliations and monthly close.
- [ ] Vendor register, security reviews and business continuity/restore tests.

### Gate 2 — Must be in place before commercial plan/account-pack sales
- [ ] Approved product catalogue, price book and plan/entitlement model.
- [ ] Billing, invoice/receipt, payment reconciliation, tax treatment, refunds and cancellation workflows.
- [ ] Customer support, complaint handling, published service status and customer contracts.
- [ ] Product-level email events and preferences, with separate transactional and marketing policies.
- [ ] OPoint account-pack emails only after the plan lifecycle and actual account entitlement source exist.

### Gate 3 — Scale readiness
- [ ] Board and executive reporting pack with source-backed KPIs.
- [ ] Independent financial and security review cadence.
- [ ] Documented incident exercises and restore drills.
- [ ] Sales and partner pipeline discipline, renewals and customer-success ownership.
- [ ] Insurance review and regional-market legal review before expansion.

## Completion rule

A checklist item is complete only when an accountable owner, approval, source record and evidence artefact exist. A code commit, green CI run, published email template or successful deployment does not by itself prove incorporation, regulatory compliance, a customer notification delivery, a tax filing or an operational control.
