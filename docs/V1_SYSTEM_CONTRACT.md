# Otya ecosystem v1.0.0 system contract

**Current business-only release target — 29 December 2026.** This replaces the former media-focused proposal; history remains in Git. v1.0.0 is the coordinated first supported release of the whole ecosystem, not a declaration that it has been published or passed all acceptance gates.

## Product and service ownership

| Component | Sole responsibility |
| --- | --- |
| Otya Client | Customer account, Otya purchases/receipts, notices, support and permitted customer operations |
| Atlas | Private company staff, branches, stock, sales, finance, reconciliation, controls and operational workflows |
| Official website | Company information, shop services, help and verified downloads, not a second customer or company application |
| OID | Identity/security, verified email, OTP, sessions, account recovery, MFA and phone-ownership verification |
| OEnd | Gateway, shared API contracts, provider ingress, integration orchestration and common operational policies |
| O | Internal intelligence, support assistance and authorized operational tooling within user/role scope |
| OBackup | Independent backup, integrity, restore and continuity controls |

One business, one identity authority, no company signup or public staff access. Public Otya Client accounts gain no company authority. Keep separate identity, financial and recovery data boundaries; product membership and permissions are server enforced. Shared source, UI tokens, API schemas, telemetry and CI reduce duplication; immutable deployed identifiers remain compatibility contracts.

## Communications and payments

OID generates and consumes codes exactly once. Routine identity uses email; EgoSMS is the centralized transport for explicit phone ownership proof, not a second identity authority or indiscriminate notification channel. Provider credentials are isolated in the owning service. An accepted transport response is not proof of delivery: correlate receipt, challenge and recipient, suppress blind retries, enforce quotas and verify the actual environment before enablement. Keep paid delivery and financial execution disabled until their documented acceptance gates have been met.

Otya is not a wallet. Atlas records and reconciles agency operations without pretending to operate payment networks. Approved merchant payment flows require verified provider identity, idempotency, replay protection, settlement and reconciliation. No implicit migration or production activation.

## Portability and operational integrity

Use versioned contracts, explicit runtime/storage adapters, isolated provider credentials, deterministic builds, domain and data ownership, and independent recoverability. Cloudflare is the current deployment control plane; OID is the canonical account/session authority. Firebase supports approved push delivery only: FCM is transport only, never account or business data authority. Verify package/signing identity before any registration; do not reuse retired product identities. Remote Config cannot override identity, financial, or maintenance safety gates.

Use private, verified portable SQL archives and separately retained object/config backups, off-provider encrypted copies, isolated restoration, write fencing and measured recovery targets. A backup manifest is not restore certification. No data destruction or history rewrite merely to clean up a label.

## Release evidence

Require source, static analysis, dependency/security checks, integration and regression tests, authenticated staging, accessibility and mobile acceptance, signed APK evidence, provider consent and delivery/reconciliation evidence, restoration and rollback evidence. Production releases are explicit, scoped, reviewable and recorded. No tag, public release claim or irreversible resource deletion until acceptance and approval. Old non-business endpoints fail closed; they must not lead to an active media service or be promoted by public navigation. Technical retirement markers and historical records are not features.

### Retirement rollout evidence

Candidate source tests require retired public media paths to return neutral HTTP 410. The independent read-only production smoke workflow uses the explicitly recorded `OTYA_V1_MEDIA_RETIREMENT_DEPLOYED` repository variable (default `false`) because live production remains unchanged until an authorized deployment. After deploying OEnd, require 410 post-deploy checks before recording `true`; a rollback restoring old pages requires resetting the baseline. Never treat both 200 and 410 as equivalent.
