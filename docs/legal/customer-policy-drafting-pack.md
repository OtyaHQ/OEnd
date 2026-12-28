# Otya customer policies — drafting pack

**DRAFT — NOT FOR PUBLICATION OR CUSTOMER ACCEPTANCE**

Prepared: 10 November 2026; revised 21 December 2026. The current public /terms and /privacy pages and OID consent constants are versioned 24 November 2026. The text below is proposed, not effective. This draft describes additional terms needed before OtyaPoint offers retail, agency and bill-payment services. A Ugandan advocate and the actual licensed service principals must review and approve it before the text is published or a legal version is activated.

## A. General Terms of Service — proposed content

### 1. Operator identity
The final document must identify the actual individual or incorporated legal person that sells the goods or provides each service, registration details where applicable, physical/contact address, official email/phone and complaint escalation channel. Do not publish Otya Holdings Limited as an already registered company until registration is complete. Where different entities operate different products, identify the operator for that product at checkout, in the receipt and in the agreement.

### 2. Products and prices
Display the product name, condition (new/used/refurbished), key specifications, stock availability, total price and applicable taxes before the customer commits. Prices and promotions must not be misleading. A sales record must identify the item, quantity, price, payment method and receipt/reference number.

### 3. Orders and payment
Explain when an order is accepted, when title/risk passes, what happens if stock is unavailable, whether a deposit is refundable, how a payment is confirmed and how a receipt is issued. Never treat a pending provider response as a successful payment. Do not request a customer PIN, OTP, full card number or provider password.

### 4. Digital and third-party services
For airtime, data, bill payments, mobile money and other provider services, identify the actual provider/principal, the service being purchased, the amount, any disclosed fee, reference, expected completion and the provider's dispute/reversal rules. State clearly whether the shop acts as an authorised agent/merchant under a written agreement. Do not imply the Otya software itself is the issuer of electronic money or a licensed payment service provider.

### 5. Returns, refunds and warranties
Publish a separate Returns, Refunds and Warranty Policy. It must distinguish:
- physical goods that are defective, damaged, incorrect or materially misdescribed;
- change-of-mind requests, where permitted by law and the disclosed policy;
- manufacturer and shop warranties, with the responsible warranty provider and duration;
- cancelled or failed digital/provider transactions, where the provider's confirmation and reversal process controls;
- remedies, evidence, timelines and complaint escalation.

Do not use a blanket “no refunds under any circumstances” clause. Fill in the approved inspection/return window, exclusions, transport responsibility and warranty steps after legal review and after checking supplier agreements.

### 6. Acceptable use
Customers must not use the service for fraud, impersonation, money laundering, sanctions evasion, unauthorised access, harassment, unlawful content, intellectual-property infringement or attempts to bypass security and transaction controls. Suspicious financial activity must be escalated under the applicable principal/provider procedures and law.

### 7. Availability and transaction status
The service may be interrupted by telecom, network, power, bank, provider or Cloudflare outages. Show transaction states accurately: DRAFT, SUBMITTED, PENDING, SUCCESS, FAILED, REVERSED or UNKNOWN as appropriate. Re-query uncertain transactions and reconcile them; never automatically retry a money-moving request unless the provider contract and idempotency controls make that retry safe.

### 8. Complaints and disputes
Name the first-line support contact, minimum information required (receipt/reference, date, amount and provider), escalation route to the licensed principal, and any regulator contact required by the principal. Do not publish an invented response deadline or regulator escalation pathway.

### 9. Governing law and mandatory rights
Ugandan law applies where legally appropriate. No term may remove a consumer's non-waivable statutory rights. Liability and dispute clauses require review by a Ugandan advocate.

## B. Privacy Notice — minimum required content

### Controller and contact
Name the actual data controller and its contact details, identify any data protection officer/privacy lead, and provide a dedicated request channel. The legal operator must confirm these details before publication.

### Data categories
Document only what each feature actually needs:
- account identity, names, email/phone and linked login identity;
- retail order, product, stock, receipt and support records;
- payment/agency provider references, amounts, agent/outlet IDs, status, cash/float and reconciliation records;
- device/app diagnostics, security logs and fraud-prevention signals;
- support messages, attachments and feedback;
- consent, policy version, timestamp and marketing preference;
- cookies and optional analytics identifiers.

Never collect or store customer PINs, OTPs, passwords, card verification values or reusable provider credentials.

### Purposes and lawful grounds
Map each purpose to its actual lawful basis: account/service performance, legal obligation, legitimate interests with an assessment where applicable, or separate opt-in consent for optional marketing. Do not use a single blanket consent to cover all purposes.

### Recipients and international processing
List Cloudflare, Resend, GitHub, Google/Firebase, Telegram and payment providers only for the functions they actually perform. Distinguish a processor acting under Otya's instructions from an independent controller. Identify relevant countries/locations and confirm applicable transfer safeguards before data is sent outside Uganda.

### Retention
Create an approved schedule per record class (identity, payment ledger, receipt, audit, support, diagnostics, marketing and security). Financial/tax/AML, dispute and legal-hold requirements may override deletion requests for the required period. Do not promise immediate deletion of records that must lawfully be retained.

### Individual rights and requests
Provide a process for identity-checked access, correction, deletion, objection, restriction and withdrawal requests as applicable under Ugandan law. Track the request, verify the requester, record the decision, and explain any lawful refusal or retention.

### Security and breach response
Explain that reasonable technical and organisational controls are used; do not promise perfect security. Internally, maintain incident severity, containment, evidence preservation, impact assessment, regulator escalation, affected-person communication where required, and post-incident review.

### Cookies, analytics and marketing
Describe necessary session/security cookies separately from optional analytics/marketing. Give users a clear choice where consent is required. Keep marketing consent separate from service terms, unbundled, default-off and revocable.

## C. Payment and Agent-Service Disclosure — proposed per transaction

Before accepting cash or a digital payment, show:
1. the licensed bank/payment provider/e-money issuer whose service is being used;
2. the OtyaPoint outlet's exact authorised role and agent identifier where applicable;
3. the service type and customer identifier (masked where possible);
4. amount, currency, provider charge and Otya/service fee separately;
5. transaction limits and any prerequisites;
6. confirmation/reference and what pending, success, failed and reversed mean;
7. expected processing time only where the provider publishes or contractually confirms it;
8. complaint, failed-transaction and reversal contact;
9. a receipt with the provider's reference, not just an internal Otya request ID.

A user must not be charged twice for an uncertain transaction. The system must first query/reconcile the original provider reference.

## D. Pre-publication decisions still required

- [ ] Confirm actual operator (individual or incorporated entity) and business registration details where required.
- [ ] Confirm PDPO registration certificate, controller/processor classification and privacy officer.
- [ ] Confirm licensed principal and signed agent/merchant contract for every financial product.
- [ ] Confirm service fees, transaction limits, settlement, float, cash custody and reversal rules in writing.
- [ ] Confirm tax, VAT, TIN and EFRIS classification with URA/qualified accountant.
- [ ] Confirm product warranty sources, return windows and supplier terms.
- [ ] Complete data inventory, processor contracts, international transfer review and retention schedule.
- [ ] Legal review and approval by a Ugandan advocate.
- [ ] Publish each approved policy with a version, effective date, content hash and accessible URL.
- [ ] Only then coordinate public page publication, policy registry, TERMS_VERSION / PRIVACY_VERSION, and all clients. Obtain fresh terms acceptance where required; distinguish acknowledging a privacy notice from consenting to an optional processing purpose. Never retroactively label the November acceptance as a new version.

## E. Provider integration boundary

Interswitch's current public Quickteller Bills Payment v5 guide describes categories, billers, payment items, customer validation, payment and transaction enquiry, and gives QA and production base URLs. It also documents an Interswitch merchant account, Terminal ID, credentials and virtual-card settlement prerequisites. That guide's amount examples are in NGN/kobo; it does not, by itself, prove that a particular Uganda merchant profile, UGX biller set, terminal or production service is enabled. Obtain written Uganda-specific confirmation and merchant-specific documentation before implementation or launch.

Quickteller Business merchant products, Interswitch Bills Payment v5 and Interswitch's other acquiring/agency APIs must be modelled as separate integrations and contracts. Do not infer that access to one grants access to the others.


## F. Revised public terms — copy for review (not effective)

### Scope and operator

Otya is a product brand. For services currently contracted in an individual capacity, the operator is Peter Katabira. Otya Holdings Limited is the intended parent entity whose incorporation has not been confirmed for this release; do not describe it as an incorporated provider or licensed financial institution. If the operator changes, the applicable notice, contracts and processing records must identify the new operator before the change takes effect.

These terms cover Otya Account and the public software and websites. Omy Play offers personal local-media features; core local playback does not require an account. OPoint is the physical shop and its company-use software; OEnd, OID administration and OPoint operational tools are not public merchant or self-service sign-up systems. Staff access is invitation-based and subject to the operator's authorization and least-privilege controls.

### Accounts, media and service security

Keep account information accurate, secure your devices, and do not share account passwords, verification codes, recovery credentials or provider PINs. Request account recovery through the official account interface. Otya may restrict compromised or abusive accounts to protect people and services and will provide a route to request review through support, subject to lawful or security-related restrictions.

You retain rights in your own media; accessing local media to provide a chosen feature does not transfer ownership to Otya. Only use, share and transfer content you have the right to use. Do not use services for fraud, unlawful content distribution, harassment, malware, unauthorized access or interference with the service.

### Physical retail and third-party services

Physical-shop transactions are made in person. The website does not offer an online cart, checkout, wallet or payment service. Where an authorized third-party financial service is actually available at the shop, the relevant licensed principal, agent role, amount, fees, limits, receipt reference, and dispute or reversal procedure must be disclosed before the transaction. Do not describe a pending or uncertain transaction as completed. No new payment or agency service is activated by this notice.

For goods that are defective, damaged, wrong or materially misdescribed, contact support or the shop with the proof of purchase. Applicable legal remedies and valid manufacturer or shop warranties remain available. Terms specific to a provider or warranty may apply; they do not override mandatory customer rights. No blanket no-refund rule is created.

### Updates, availability and liability

Software and security features may change. Material changes to these terms will be published with an effective date; where fresh acceptance is required, users will be shown the new terms before acceptance. Temporary interruption, maintenance, or third-party outages may affect availability. To the extent permitted by applicable law, indirect or consequential losses may be limited; nothing in these terms excludes liability or remedies that cannot lawfully be excluded, including mandatory consumer rights. Ugandan law applies where legally appropriate.

For account, product or transaction concerns, contact support@otya.site. Provide a brief description and relevant non-secret reference number; never send a password, OTP, account access token, payment PIN or full card credentials.

## G. Revised public privacy notice — copy for review (not effective)

### Data controller and purpose

For services operated in an individual capacity, Peter Katabira is the current operator. Otya is the brand. A verified privacy contact and the responsible controller's particulars must be confirmed for this notice before publication. Customers can contact support@otya.site for privacy enquiries.

The purpose and scope of processing depend on the product used. Otya Account may process identifiers, contact details, authentication and linked-identity state, security and consent records, and support messages to manage the account and protect the service. Optional connected features may use relevant installation/application information, notification and update delivery, diagnostics and support content. OPoint internal operations and in-person retail or authorized service records are separate from public media activity. Collect only the information necessary for the relevant purpose and prevent cross-product access except where specifically authorized.

Core local playback and on-device search do not require a cloud account; local media is not uploaded merely because the user plays, browses, searches or organizes it. Explain separately any optional transfer or cloud-connected feature before use.

### Processing grounds and choices

List the verified lawful ground for each purpose in the processing inventory before activating this notice. Service delivery, account security, applicable legal obligations and optional marketing are distinct purposes; a privacy notice acknowledgment is not blanket consent. Marketing must be optional and default-off, and the user may withdraw consent without losing core account or local playback access. Necessary security and transactional messages are not marketing; users cannot opt out of a message essential to an action they request.

### Providers and international processing

Cloudflare supports infrastructure; Resend supports transactional email; Google/Firebase support the relevant opted-in identity, notification or app services where enabled. Telegram is only for announcements and notifications, not account identity, verification, recovery or MFA. Identify other processors only when actually used, including their purposes and data flows. Explain cross-border processing and any applicable safeguards after the specific countries, provider terms, onward transfers and Uganda PDPO requirements have been verified. Do not assert that global providers keep every record in Uganda or that transfer compliance is complete.

### Retention and deletion

Retain information only for the purpose and period required by applicable law, security, documented operational need, or a valid legal hold. Establish and approve the actual record-by-record retention schedule before publication. Expiring verification challenges are temporary; security logs and operational records have separate retention purposes. For valid account deletion requests, revoke access and delete the account and associated server-side data that no longer needs to be retained. Legally required records, dispute records, and backups awaiting ordinary rotation may be retained only as applicable, with restricted access and documented deletion handling. Local-only files remain on the user's device. Account deletion is not the same as deleting a separate shop receipt or a provider transaction record.

### Rights, security and complaints

Individuals may request information, access, correction, deletion, objection, withdrawal of optional consent, or other rights as applicable under Uganda's Data Protection and Privacy Act and Regulations. Contact support@otya.site; Otya should acknowledge, verify identity proportionately, record the request, respond within applicable requirements, and explain any lawful limitation. Never request a password or verification code by email for a rights request. Individuals may also contact Uganda's Personal Data Protection Office at https://pdpo.go.ug/ about privacy concerns.

Use reasonable technical and organizational controls, including scoped access, secure credentials, protected data transmission and auditable security operations. No service can guarantee perfect security. A confirmed incident must be handled under the approved incident and applicable reporting process.

## H. Account deletion page — proposed clarification

Users can request deletion through the app's existing account interface or contact support@otya.site without the app. The support process verifies the account owner without asking for a password, OTP, access token or secret. Explain the scope, applicable lawful retention and the separate status of product-local media, receipts and third-party financial records. Do not promise universal or immediate physical erasure from all systems. Provide a record of the request and a status or outcome after completion, subject to the verified workflow.

## I. Private company system — mandatory technical acceptance before policy activation

- [ ] Verify OEnd and OPoint source visibility and deployments separately from Omy Play's public release; no public self-service company provisioning, no direct internal API endpoints, no new staff invitation until authenticated and scoped.
- [ ] Maintain a current inventory of identifiable data across OID, OEnd, OPoint, Omy, email/SMS providers, telemetry, AI and backups. Verify deletion propagation, retained-record exceptions, backup expiry, and requests workflow using synthetic data.
- [ ] Confirm actual operator/controller details, PDPO registration and applicable annual reporting status; do not treat internal-only use as exemption from privacy obligations. Review the cross-border arrangements with PDPO/counsel.
- [ ] Obtain written legal approval and hash the approved content. Preserve November 24, 2026 terms and privacy versions in an immutable archive; choose a future effective date only when ready.
- [ ] Verify all OID and app consent clients display precisely the same active policy version and do not silently accept for users. Keep separate optional marketing preferences. Test updates and multi-product sign-in.
- [ ] Review current provider contracts, email/SMS templates, sending domains, anti-phishing copy, support rights handling, and incident procedures; perform staged OTP and deletion tests without real customer information.
- [ ] Keep payment provider actions disabled until the licensed principal, agreement and production readiness gates pass. This draft is not a licence, contract, or evidence of registration.

Official references reviewed 21 December 2026:
- Uganda Personal Data Protection Office: https://pdpo.go.ug/
- Data Protection and Privacy Regulations, 2021 (including access, correction and international processing): https://pdpo.go.ug/media/2022/03/Data_Protection_and_Privacy_Regulations-2021.pdf
- PDPO guidance for reporting compliance: https://pdpo.go.ug/media/2024/01/Guidance-Note-on-Completion-of-the-Annual-DPP-Compliance-Report.pdf
- Bank of Uganda payment-system framework: https://bou.or.ug/financial_infrastructure_innovation

**Release rule:** Do not publish this draft or modify the live policy versions merely because a source-code change has been merged. Actual legal operator, approvals, privacy processing and financial permission evidence remain release prerequisites.
