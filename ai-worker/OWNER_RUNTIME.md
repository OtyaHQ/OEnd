# O private owner runtime

## Runtime boundary

O remains a private owner-only product. The only normal request route into this Worker is the OEnd service binding. OEnd verifies the bearer token, trusted-device identifier and owner grant with OID, then sends the internal request with the fixed `X-OTYA-Admin-ID: primary` scope.

The Worker routes `/api/admin/ai/console/*` through the `OWNER_AGENT` Durable Object namespace. The object independently checks the internal service token and primary-owner scope before handling a request. It is not exposed through `workers.dev`, a public custom domain, `routeAgentRequest()` or a public WebSocket endpoint.

## State ownership

| Data | Authoritative store |
| --- | --- |
| Conversation messages and conversation records | O's D1 database |
| Pending proposals; approval/cancellation decisions | O KV for expiring proposals; D1 execution ledger for authoritative decisions |
| Owner runtime coordination, request quota and operational metadata | Per-owner Durable Object SQLite |
| AI inference routing and model policy | Cloudflare AI Gateway + Workers AI |

The Durable Object must never duplicate message bodies, credentials, OTPs, provider payloads or approval tokens. D1 remains the canonical conversation and audit store. The Durable Object stores only a short chat rate-limit window and non-sensitive operational metadata (request count, route name, status and duration).

## Guardrails

- One named Durable Object instance per trusted owner scope; the current owner gateway supplies `primary`.
- Only the internal OEnd service route can reach the object under the existing OID owner-grant verification path.
- Chat is bounded to 30 requests per 60 seconds per owner instance. The quota is committed in a Durable Object storage transaction.
- The object forwards the original request to the existing `handleOwnerConsole` implementation. It does not bypass the existing human-approval flow for external writes.
- External actions must be approved with the exact proposal ID and token through the trusted-device owner endpoint. Unbound conversational approval or cancellation never chooses a proposal.
- D1 serializes approval and cancellation on the same primary key, including when a KV replica is stale or unavailable. Existing ledger schema is preserved: cancellation uses a terminal failed row with reason `cancelled_by_owner` and surfaces as cancelled, not as a provider failure.
- Expired proposals cannot run. A provider timeout or failure to persist completion surfaces as unconfirmed; the claim prevents retries. The owner checks the provider before preparing any replacement. A KV presentation-cache error does not negate a recorded provider acceptance.
- Existing D1 conversation history and one-execution-per-action protection remain intact.
- The `GET /api/admin/ai/console/status` response includes only bounded runtime health metadata. `GET /api/admin/ai/console/runtime` is available on the same private internal path.

## Rollout

This source change declares the SQLite-backed Durable Object class in Wrangler and exports it from the O Worker entry point. The first authorized O Worker release provisions its namespace. It is not active in production until that guarded release and the live private-route smoke tests succeed.

Rollback is a source/config rollback of the O Worker binding and route after confirming the prior O worker version is healthy. Do not delete a provisioned namespace or its SQLite data as part of routine rollback.

## Future Agents SDK work

This change establishes native per-owner Durable Object state and routing. It does not yet install the separate Agents SDK Lifecycle or an AI harness. That integration must be version-locked, tested against the existing AI Gateway/approval contracts, and introduced without making any owner action autonomous or bypassing approval.
