# O — shared internal ecosystem intelligence

**Current decision: 28 December 2026.** O is the one shared AI service for Otya's internal systems, not a standalone public app or a service restricted in purpose to the owner. OID owns identity, OEnd owns service integration and APIs, Atlas owns staff/business records, and OBackup owns recovery. The customer app must never inherit staff or owner access. The retired media product is not an active service.

## Scoped access

- Internal services may request bounded, purpose-specific advice through private service bindings. They must resolve caller authorization and data scope server-side before making a request. Use product-owned APIs, never cross-database reads or owner memory.
- Owner operations are a separate privileged interface: retain OID authorization, MFA, step-up checks, explicit approval and audit. Access to O's advisory service never grants owner authorization.
- The public legacy chat endpoint remains retired; no anonymous chat, public model selection, public chatbot or direct client-to-model access.
- O may explain operational status, draft communications and recommend actions. AI output is not permission, a payment confirmation, an accounting event or evidence of task completion. No raw personal records, credentials, PINs, OTPs, provider secrets or session tokens in prompts.

## First shared service capability

`POST /internal/o/assist/operations-summary` accepts only allowlisted operational count metrics, a service scope and a fixed time window. It is advisory only, rate-limited, bounded, authenticated with a dedicated service token, uses the existing AI gateway and cannot invoke tools or owner memory. OEnd may call it through its existing private O binding after applying the product's authorization boundary. No public gateway route is created. The dedicated Workers-scoped service token was provisioned in the existing secret store on 28 December 2026; source bindings and a 10-per-minute limiter are configured for the next reviewed deployment. The flag remains false until private live acceptance.

Activation requires the dedicated service secret `OTYA_O_INTERNAL_ASSIST_TOKEN` bound only to the authorized OEnd caller and O, a scoped rate limiter `O_INTERNAL_ASSIST_RATE_LIMITER`, `O_INTERNAL_ASSIST_ENABLED=true`, secure gateway logging configuration and authenticated staging/negative tests. Until then requests fail closed. These are new capability-specific settings, not changes to the privileged owner session configuration.

## Payment boundary

Retail merchant collections are limited to Otya's own goods. Agency transactions, bills, airtime and data are executed on authorized external agent SIMs, phones or portals. Atlas records and reconciles external activity. O cannot execute or approve any money movement, release goods on unknown evidence or make provider calls.

A successful build or merge is not evidence of deployment.
