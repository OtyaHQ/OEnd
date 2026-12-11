# Otya Cloudflare VPC egress probe

**Status: staging-only test component. Not a payment provider adapter.**

This isolated Worker tests whether a request made through Cloudflare Workers VPC `cf1:network` reaches the public Internet through the Otya Cloudflare Gateway configuration.

It has one authenticated route:

`GET /internal/egress-check`

The route calls exactly one fixed diagnostic endpoint, `https://www.cloudflare.com/cdn-cgi/trace`, using the `EGRESS` VPC binding. It returns only the observed source IP, Cloudflare colo and check time. It does not accept a URL from the caller, accept payment payloads, access databases, call MTN/Airtel/Interswitch, send messages or modify OEnd.

## Why this probe exists

Cloudflare documents that public Internet egress through Gateway uses a VPC Network binding with `network_id = "cf1:network"` and that the request must use the binding's `fetch()`. A normal global `fetch()` does not use this path. A Tunnel, Mesh node or WAN on-ramp is not required for public Internet egress.

Workers VPC is currently beta and is documented as available on Free and Paid Workers plans during beta. Gateway must be configured, and its HTTP and Network proxy must be enabled for those policies and logs to apply.

Dedicated Gateway egress IPs are Enterprise-only. Ordinary Gateway egress uses shared Cloudflare source IPs. A shared address is not an acceptable substitute where a bank or provider requires a fixed Otya-specific allow-list IP.

## Account readiness checks recorded on 2026-12-11

The read-only Otya account inventory showed:

- A Cloudflare Access organization exists.
- No Gateway locations were returned.
- No dedicated Gateway egress CIDR pairs were returned.
- Gateway certificate binding was reported as `pending_deployment`.
- Gateway PII redaction was reported as disabled.
- The read did not establish whether HTTP and Network proxying are enabled.

These are gaps to resolve before interpreting a probe as proof that Gateway policies are applied. The probe itself does not enable Gateway, create a location, add an egress policy or change the existing Gateway rules.

## Security and operational boundary

- This Worker has no production hostname, route, database, KV, R2, Queue, Workflow or product Service Binding.
- The only executable network destination is the fixed Cloudflare trace URL.
- The endpoint requires a high-entropy `PROBE_TOKEN` secret (minimum 32 characters).
- The secret must be added through the staging deployment workflow, never committed to source.
- Response bodies are bounded to 2 KiB, redirects are rejected, query strings are not accepted, and errors do not expose upstream response details.
- The Worker logs and traces are enabled with query-string redaction; the handler does not log request data.
- Do not configure payment-provider credentials on this Worker.

## Staging deployment

The deployment is deliberately manual. It requires these GitHub Actions secrets:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN_STAGING` — a staging-scoped token with only the Worker deployment permissions required.
- `OTYA_PROVIDER_EGRESS_PROBE_TOKEN` — a randomly generated high-entropy bearer token of at least 32 characters.

From GitHub Actions, run **Deploy Otya Cloudflare VPC egress probe** on `main`. Enter `DEPLOY-OTYA-VPC-EGRESS-PROBE` and separately attest `GATEWAY-HTTP-NETWORK-PROXY-READY` only after the HTTP and Network proxy, a test location and Gateway logging have been verified. The workflow skips deployment if either value is wrong.

The workflow deploys only `otya-provider-egress-probe` to `https://otya-provider-egress-probe.otyahq.workers.dev`, installs `PROBE_TOKEN` as a Worker secret, and performs a smoke request. If required secrets are missing, the workflow stops before deployment.

## Interpreting the result

A successful response proves that the Worker reached the fixed trace endpoint using the VPC binding and identifies the source IP observed by that endpoint.

It does **not** by itself prove that the request matched an Otya Gateway policy. Confirm the matching DNS/HTTP/Network event in Gateway logs separately. Do not claim a fixed provider allow-list IP unless the returned source IP matches an Otya-dedicated Gateway egress IP configured for the relevant policy.

If the request fails or Gateway logs do not show it, stop. Do not add a provider adapter, enable live money movement or fall back to a different cloud provider automatically.

## Rollback

Disable or delete only the isolated `otya-provider-egress-probe` Worker and revoke its staging token. No Otya product runtime or production data resource needs to be changed.
