# Otya Uganda Mobile-Money Connector

**Status: fail-closed foundation. Not certified for live collections, payouts or SMS.**

This is a separately deployable Node.js 22 package inside the OEnd monorepo. It is not a second public Otya API. OEnd remains the only public API at api.otya.site.

> **Hybrid target:** AWS is reserved for MTN/Airtel mobile-money execution. Other applications, identity, ledger, messaging and existing biller integrations retain their current Cloudflare boundaries. Interswitch and SMS code below describes dormant legacy proposals, not deployable AWS scope. See [hybrid deployment and recovery](../../docs/architecture/HYBRID_PAYMENT_RECOVERY.md). No live activation is authorized.

## Architecture

~~~text
Oweb / native apps
        |
        v
api.otya.site (OEnd)
  - OID authentication
  - Atlas company/branch/financial authorization
  - payment intent, business limits and audit
  - canonical financial status
        |
        | private Worker-to-service connection
        v
Approved private transport (current: Workers VPC / Tunnel)
        |
        v
EC2 connector
  Nginx loopback -> Fastify -> BullMQ worker
        |
        +--> MTN MoMo Uganda
        +--> Airtel Money Uganda
        |
        +--> dedicated PostgreSQL execution store
        +--> private Redis queue
~~~

OEnd authenticates the person and creates the financial intent. Atlas decides company membership, branch scope and financial permission and remains the authoritative ledger for Atlas transactions. The connector executes only an approved provider instruction. It does not own wallet balances, business permissions, settlement ledgers or customer account state.

The provider callback URL should remain under the single public API hostname, for example api.otya.site/v1/webhooks/payments/mtn. OEnd receives the provider request and forwards the exact raw body and provider authentication headers to the connector through the private Worker-to-service path. The connector's webhook handlers are not intended to create another public API hostname. Cloudflare transport is the current planned ingress, not a requirement in the application code; future company-owned ingress must preserve private routing, TLS, authentication and replay protection. OEnd's forwarding implementation and Workers VPC binding remain integration gates.

## Why EC2 and an Elastic IP

The Elastic IP provides a stable outbound IPv4 address for providers that require source-IP allow-listing. Associate it with the EC2 primary network interface in a public subnet routed through an Internet Gateway. The EC2 Security Group should have no inbound rules. UFW also denies inbound traffic. Administration uses Systems Manager Session Manager, not public SSH.

A single EC2 instance and one EIP form a single-instance failure domain. PM2 restarts a process; it does not provide host high availability. Keep an AMI/replacement runbook and a tested process for re-associating the same EIP with a replacement network interface.

AWS charges for public IPv4 addresses, including Elastic IPs. Confirm current regional pricing before provisioning.

## Security model

### OEnd internal calls

Every /api/* request requires all of:
- X-Internal-Secret
- X-Internal-Timestamp (Unix seconds)
- X-Internal-Nonce (unique random value)
- X-Internal-Signature (sha256 HMAC)

The HMAC is calculated over method, exact path plus query, timestamp, nonce and SHA-256 hash of the exact raw request body, newline-separated. The connector checks the secret in constant time, enforces a short timestamp window and stores the nonce in PostgreSQL to reject replay. OEnd must implement identical canonical signing.

The shared secret alone is not sufficient. Rotate the secret and HMAC key independently; never put either in a browser or mobile app.

### Provider callbacks

Provider callbacks do not use X-Internal-Secret. The current code accepts callbacks only when a provider-specific HMAC mode is explicitly configured. This HMAC mode is a generic testable primitive, not a claim that MTN, Airtel or Interswitch uses that exact header or signature algorithm in Uganda.

Before enabling a webhook, confirm the provider's actual Uganda callback authentication method. Implement that exact method: signature over raw bytes, provider token, mTLS, source-IP policy or another documented scheme. If the provider does not sign callbacks, treat the callback as a hint and require a provider-authenticated status inquiry before any financial result is trusted. A callback body can never independently create a payout or credit.

The current scaffold parses JSON callback bodies. If an approved provider sends another content type, add a raw-body parser for that documented format before enabling its route. Callback evidence is encrypted at rest and deduplicated by provider plus raw-body digest. Do not write phone numbers, OTPs, full webhook bodies, payment PINs or tokens to application logs. Encrypted database evidence is the audit record; plaintext operational logs are not an appropriate financial payload archive.

### Idempotency and transaction integrity

PostgreSQL is the durable connector execution store. reference_id is unique across collection, disbursement and SMS operations. The same reference plus the same normalized request returns the existing operation; the same reference with a different payload returns HTTP 409.

Redis/BullMQ is queue orchestration, not the financial source of truth. The transactional outbox is committed with an operation so the worker can recover after a Redis or process outage. A timeout after provider submission remains unknown until an authenticated status inquiry establishes the outcome. Never issue a second payout just because the first request timed out.

Atlas must also enforce its own unique ledger reference. Connector idempotency does not replace Atlas ledger idempotency.

### Payload protection

Recipient details and webhook evidence are encrypted using AES-256-GCM before connector database storage. Use a dedicated key from AWS Secrets Manager or Parameter Store, KMS-encrypted storage, TLS connections to private databases, least-privilege IAM and strict retention policies.

OID generates and verifies OTPs. This service only transports an approved SMS body. Resend remains OEnd's transactional email provider; do not add a second email engine here.

## Implemented foundation

- Fastify API skeleton with health/readiness, JSON body limit, security headers and rate limiting.
- Internal shared-secret, timestamp, HMAC and single-use nonce checks for /api routes.
- PostgreSQL unique reference, operation state, transactional outbox, webhook deduplication, nonce and audit tables.
- AES-256-GCM encrypted provider payload and callback storage.
- BullMQ worker/outbox skeleton.
- Webhook route skeleton with disabled-by-default provider authentication.
- Nginx loopback reverse proxy, Cloudflare Tunnel example, PM2 process config and Ubuntu bootstrap.
- HMAC tests for internal calls and callback primitives.

Provider adapters are not registered yet. The API returns a controlled unavailable response for payment providers until the Uganda contracts, authentication, endpoint schemas, account checks, transaction-status inquiry and webhook behavior are accepted. SMS is also disabled until sender ID and provider integration are approved. Environment variables cannot activate unreviewed money movement.

## Provider-specific gates

### MTN MoMo Uganda

The MTN Uganda developer portal describes RequestToPay, Transfer, GetTransactionStatus and ValidateAccountHolder capabilities. Register the Otya merchant/application, obtain the Uganda products, sandbox and production credentials, subscription keys, limits, pricing, callback contract, status inquiry schema and written go-live approval.

Portal: https://momodeveloper.mtn.com/

### Airtel Money Uganda

Register an application with Airtel Africa's Developer Portal, select Uganda, and request the required Account/KYC, Collection and Disbursement products. Obtain the exact country-specific base URLs, OAuth scopes, callback authentication and status inquiry API from the approved application. Verify source-IP allow-list requirements with Airtel support.

Portal: https://developers.airtel.africa/

### Interswitch / Quickteller

Do not infer Uganda UGX or payout availability from general Quickteller public examples. Obtain written confirmation for the Otya Uganda legal entity, UGX merchant account, country-specific endpoints, merchant code, pay-item configuration, allowed payment channels, status inquiry, callback security, settlement and explicit disbursement approval.

Portal: https://developer.interswitchgroup.com/

### SMS

Use Africa's Talking or EgoSMS only after the Uganda sender ID is approved and the commercial terms, delivery receipts, retries, country route and throughput limits are confirmed. OID remains responsible for OTP generation and verification; the connector does not generate OTPs.

## API proposal

All /api/* routes require the internal headers described above.

- POST /api/collect/mtn
- POST /api/collect/airtel
- POST /api/collect/interswitch
- POST /api/disburse/mtn
- POST /api/disburse/airtel
- POST /api/disburse/interswitch
- GET /api/operations/{referenceId}
- POST /api/notify/sms
- POST /webhooks/mtn
- POST /webhooks/airtel
- POST /webhooks/interswitch

Collection and disbursement bodies use integer amountUgx, currency UGX, a unique referenceId and an E.164 Uganda phone number (+256...). The exact provider payload is built by the accepted adapter, not passed through from the client.

## Ubuntu 24.04 deployment

### 1. AWS prerequisites

1. Create a VPC with a public subnet and Internet Gateway route for EC2 egress. Place PostgreSQL and Redis in private subnets.
2. Launch Ubuntu 24.04 LTS and attach an instance profile with AmazonSSMManagedInstanceCore. Enable IMDSv2.
3. Allocate one Elastic IP and associate it with the EC2 primary network interface. Give that address to each provider for allow-listing and verify actual outbound source IP.
4. Attach a Security Group with no inbound rules. Allow only required outbound HTTPS, Cloudflare Tunnel connectivity, DNS/NTP and private database/Redis access. Confirm the actual Tunnel egress ports against current Cloudflare documentation.
5. Encrypt EBS and databases. Enable RDS automated backups and point-in-time recovery. Use private TLS-enabled PostgreSQL and authenticated Redis.
6. Use SSM Session Manager for administration. Do not open SSH, HTTP or HTTPS to the internet.

### 2. Bootstrap packages and firewall

Connect through AWS Systems Manager Session Manager, then run:

~~~bash
sudo bash deploy/bootstrap-ubuntu.sh
~~~

The bootstrap script installs Node.js 22, Nginx, UFW and PM2, creates a non-root otya service account, and denies inbound host traffic. The AWS Security Group must also have no inbound rules; UFW does not replace the AWS firewall.

### 3. Deploy the package

~~~bash
sudo chown -R otya:otya /opt/otya/ug-payment-connector
sudo -u otya bash -lc 'cd /opt/otya/ug-payment-connector && npm ci --no-audit --no-fund && npm run check'

sudo chown root:otya /etc/otya/ug-payment-connector.env
sudo chmod 0640 /etc/otya/ug-payment-connector.env
~~~

Use the committed connector package-lock.json and the same Node.js 22 release tested in the connector CI workflow. Never generate or update dependencies on a production host. The release workflow runs npm ci, build, tests, and a high-severity dependency audit. A successful CI run with the committed lock is a release prerequisite; it does not certify actual provider behavior. Store production secrets in the root-managed environment file or preferably fetch them from AWS Secrets Manager at deployment/runtime using the EC2 instance role. Never add them to GitHub or app builds.

Apply schema.sql through a controlled migration to the dedicated PostgreSQL database. Do not reuse OEnd D1 or connect directly to Opoint's database.

### 4. Configure Nginx and PM2

~~~bash
sudo cp nginx/connector.conf /etc/nginx/conf.d/otya-connector.conf
sudo nginx -t
sudo systemctl enable --now nginx

cd /opt/otya/ug-payment-connector
sudo -u otya pm2 start ecosystem.config.cjs
sudo -u otya pm2 save
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u otya --hp /opt/otya
~~~

Verify the generated systemd unit runs PM2 as the otya service account. Do not run the API or worker as root.

### 5. Configure Cloudflare Tunnel

Create a Cloudflare Tunnel in the Otya account and route connector-internal.otya.site to http://127.0.0.1:8081 using cloudflared/config.yml.example. Store its credential file root-owned with mode 0600 under /etc/cloudflared and enable cloudflared as a systemd service.

Use Cloudflare Workers VPC for private Worker-to-connector access. Workers VPC is currently beta; direct tunnel binding requires the Connectivity Directory Admin role. The tunnel should use QUIC and the EC2 outbound Security Group must allow UDP 7844. Use cloudflared 2025.7.0 or later and verify the currently required egress ports before launch. Cloudflare recommends remotely managed tunnel configuration; the checked-in config.yml.example is a locally managed example only. If the Otya account does not enable Workers VPC, use a narrowly scoped Cloudflare Access service-auth policy restricted to the OEnd workload. Do not expose internal /api routes to browsers or the public internet.

Provider callbacks should arrive at the existing public API hostname and be forwarded by OEnd through the private connector path. Protect the public callback path with provider-native authentication, strict body limits, rate limits, replay protection and Cloudflare WAF rules.

### 6. Verify before provider certification

~~~bash
curl --fail http://127.0.0.1:8081/healthz
curl --fail http://127.0.0.1:8081/readyz
sudo -u otya pm2 status
sudo systemctl status nginx
sudo systemctl status cloudflared
~~~

No live provider call is enabled by these checks. Use only provider sandbox credentials and test recipients during certification.

## Cloudflare SSL Full (strict)

The preferred Cloudflare Tunnel design uses an outbound tunnel from EC2 to Cloudflare and an HTTP loopback origin between cloudflared and Nginx. Full (strict) is the TLS mode for a proxied HTTPS connection from Cloudflare to a directly reachable origin; it is not required for the local Tunnel origin. Do not open public port 443 just to use Tunnel.

If direct-origin mode is deliberately selected instead, configure Nginx HTTPS with a Cloudflare Origin CA certificate and restrict inbound 443 at AWS Security Group and UFW to Cloudflare's current published IP ranges. That is a different network design and should not be combined with Tunnel.

## Acceptance gates before live activation

- Official Uganda merchant contracts and current provider API schemas accepted.
- MTN/Airtel recipient validation and provider status APIs tested in sandbox.
- Interswitch UGX collection and disbursement scope confirmed in writing.
- Stable EIP source verified and allow-listed by each applicable provider.
- OAuth tokens cached with expiry skew and single-flight refresh; tokens never logged.
- Callback authentication matches the exact provider contract; raw body verified before parsing.
- Callback receipt triggers authenticated status inquiry; reference, provider transaction ID, amount, currency, recipient and merchant account all match.
- Unknown outcomes are reconciled and never blindly retried.
- Signed callback to OEnd is implemented and retried idempotently.
- Atlas ledger idempotency and daily provider/ledger settlement reconciliation pass.
- Sandbox certification, restore test, alerting, incident and rollback runbooks accepted.
- Live flags enabled one provider and operation type at a time under explicit approval.

This package is not production-ready until these gates are complete. No AWS resource, Elastic IP, Tunnel, DNS, provider secret, provider adapter or live money movement is provisioned by this source change. Stockholm (eu-north-1) is the initial target region; actual provisioning must follow approved provider contracts, a workload cost review and existing security/recovery gates.

## Portable status transport (not activated)

OEnd includes a private status-only client in `src/lib/connector-status-client.mjs` using standard fetch and Web Crypto. It signs the existing GET operation-status route, uses one fresh nonce, validates the returned provider and reference, and treats missing, invalid or unavailable observations as unknown. The contract test uses the actual connector signature verifier. It is not connected to the gateway or ledger and cannot initiate or retry a payment. Provider-verified status and reconciliation remain mandatory.
