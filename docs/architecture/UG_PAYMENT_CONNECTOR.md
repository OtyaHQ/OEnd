# Uganda payment and messaging connector

> **Architecture notice — 2026-12-11:** The canonical decision is now [Cloudflare-only infrastructure and self-hosted portability](CLOUDFLARE_ONLY_AND_SELF_HOSTED_PORTABILITY.md). The EC2, AWS Elastic IP, RDS, Redis, IAM and AWS Secrets Manager design below is historical proposal material only. It is **not approved for provisioning or deployment**. Do not create AWS resources or deploy this connector on that plan.
>
> The current Node.js package under `services/ug-payment-connector/` is a fail-closed prototype scaffold, not a live payment runtime. The preferred hosted target is an OEnd-owned Cloudflare Worker/provider adapter, with outbound connectivity evaluated through Workers VPC `cf1:network` and Cloudflare Gateway in isolated staging. Workers VPC is beta; confirm Zero Trust/Gateway configuration, observed egress IP, provider allow-list requirements and account entitlement before relying on it. Dedicated Gateway egress IPs are a Zero Trust Enterprise add-on. If a provider requires a fixed source IP and no acceptable Cloudflare route is available, keep that provider disabled until an Otya-owned server option is available.
>
> The remaining EC2-specific sections are retained as historical technical reference for the existing prototype and must not be treated as the selected architecture. No provider adapter, provider credentials or live money movement are enabled.

**Owner:** OEnd  
**Current code:** fail-closed Node.js scaffold in the OEnd monorepo  
**Target hosted runtime:** OEnd-owned Cloudflare Worker adapter  
**Future self-hosted runtime:** Otya-owned Linux service using the same provider-neutral contracts  
**Status:** no provider adapter or production account activated  
**Reviewed:** 2026-12-11

## Decision

OEnd remains the only public Otya API. The EC2 service is a narrow provider adapter that supplies a stable outbound IPv4 address where MTN, Airtel, Interswitch or SMS providers require source-IP allow-listing. It is not a public API gateway and it does not own user identity, company permissions, wallet balances or business ledgers.

Source lives in services/ug-payment-connector/ so Otya does not create another repository or public API hostname. It is a separate runtime with its own deployment, PostgreSQL execution store, Redis queue and IAM role.

## Ownership

- OID authenticates the person.
- Opoint checks company membership, branch scope and financial permission and owns the Opoint ledger.
- OEnd validates the product request, creates the payment intent and invokes the connector through a private authenticated path.
- EC2 executes the approved provider instruction and performs provider status inquiry.
- OEnd accepts only a signed, independently verified execution result.
- Opoint posts its own idempotent ledger movement.
- OID generates and verifies OTPs. The connector transports authorized SMS content only.
- Resend remains OEnd's transactional email provider.

The connector's PostgreSQL schema stores execution state, encrypted provider payloads, deduplication evidence and audit metadata. It has no direct database access to Opoint.

## Network

~~~text
OEnd Worker
    -> Workers VPC / Cloudflare Tunnel
    -> Nginx on 127.0.0.1
    -> Fastify on 127.0.0.1
    -> provider APIs through one AWS Elastic IP
~~~

- Associate one AWS Elastic IP with the EC2 network interface. Provider requests then egress using the same IPv4 address.
- Keep EC2 Security Group ingress empty and UFW inbound denied. Administration uses AWS Systems Manager Session Manager.
- Run PostgreSQL and Redis privately, preferably as managed AWS services with backups, TLS and private security groups.
- cloudflared connects outbound to Cloudflare. Nginx and Fastify listen only on loopback.
- Use Cloudflare Workers VPC for private OEnd-to-EC2 connectivity. Workers VPC is currently beta; direct tunnel binding requires the Connectivity Directory Admin role, QUIC transport and outbound UDP 7844. Use cloudflared 2025.7.0 or later and verify current egress requirements. A narrowly scoped Access service-auth policy is the fallback.
- Provider callbacks remain on the single public API host. OEnd forwards the exact raw body and provider authentication headers to the private connector route. Do not create a separate public payments API hostname.
- One EC2 host and one EIP are a single failure domain. Keep a replacement-instance and EIP-reassociation runbook. PM2 is process supervision, not high availability.

Cloudflare Tunnel uses an outbound-created connection. Its local HTTP origin does not require Cloudflare Full (strict); that TLS mode is relevant to direct proxied HTTPS origin mode. Do not expose public 443 solely for Tunnel.

## Integrity and security

- Every /api/* request requires X-Internal-Secret, X-Internal-Timestamp, X-Internal-Nonce and X-Internal-Signature.
- HMAC binds method, exact path and query, timestamp, nonce and hash of exact raw body. PostgreSQL stores single-use nonces to prevent replay.
- Provider /webhooks/* routes do not require X-Internal-Secret. They require the provider's documented callback authentication. The current generic HMAC helper is not evidence that a given Uganda provider uses that mechanism.
- Callback evidence is encrypted at rest and deduplicated. Do not log raw customer/payment payloads in plaintext.
- A callback is a hint. Authenticated provider status inquiry must establish the final state and match reference, provider transaction ID, amount, currency, beneficiary and merchant account.
- Postgres unique reference and request-hash conflict handling provide durable connector idempotency. Redis/BullMQ is delivery orchestration only. Transactional outbox recovers after worker/queue outages.
- An ambiguous payment or payout timeout becomes unknown. Never blindly retry an outbound transfer.
- Opoint maintains its own idempotent ledger reference. Connector success alone never credits the Opoint ledger.
- Provider secrets reside in AWS Secrets Manager/Parameter Store with least-privilege instance role; use encrypted EBS/RDS, TLS, limited retention and sanitized logs.

## Provider verification

MTN Uganda's official developer portal describes RequestToPay, Transfer, GetTransactionStatus and ValidateAccountHolder products. Airtel Africa's developer portal is country-scoped and requires application/product onboarding for Uganda. Interswitch's general Quickteller material must not be treated as proof that an Otya Uganda merchant has UGX collection or disbursement entitlement. Obtain written confirmation of country, currency, merchant, channels, settlement, status and callback contract before implementation.

No adapter is registered in the source yet. This is deliberate: the exact current Uganda merchant API schemas and callback mechanisms must be reviewed from Otya's approved provider portals rather than inferred from generic examples.

## Current source foundation

The package includes Fastify HTTP ingress, internal signature and replay checks, AES-GCM encryption, Postgres schema, unique idempotency reference, transactional outbox, BullMQ worker skeleton, disabled-by-default webhooks, Nginx loopback config, Cloudflare Tunnel sample, PM2 and Ubuntu bootstrap.

No provider adapter, status inquiry, OEnd callback client, AWS account provisioning, EIP, Cloudflare Tunnel, secret or production route has been enabled. Production acceptance checklist and deployment steps are in services/ug-payment-connector/README.md.

## Runtime count

The connector is an EC2 process, not another Cloudflare Worker and not another Otya public API. It does not change the six existing Cloudflare Worker baseline or planned OWeb website Worker count.

## Production gates

1. Obtain official Uganda provider products/contracts and exact API/callback/status schemas.
2. Implement and test separate collection, disbursement, recipient validation and status adapters.
3. Add OEnd signing client, private Tunnel/Workers VPC binding and exact raw webhook forwarding.
4. Provision EC2, EIP, RDS, Redis, IAM, SSM, Tunnel, monitoring and backups in the actual accounts.
5. Complete sandbox certification, callback replay tests, status reconciliation, Opoint ledger integration and settlement checks.
6. Complete portable backups, restore drill, alerts and incident/rollback runbooks.
7. Enable one provider and operation type at a time under explicit production approval.

No live payment execution should be enabled by environment variables alone.
