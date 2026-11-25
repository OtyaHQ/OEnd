import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import { config } from "./config.js";
import { pool, consumeNonce, checkDatabase } from "./database.js";
import { encryptJson, sha256 } from "./crypto.js";
import { verifyInternalSignature, verifyWebhookHmac } from "./security.js";
import { getAcceptedAdapter, assertMessagingAdapterAccepted, providerReadiness } from "./providers.js";
import {
  createOperation,
  getOperation,
  storeWebhook,
  IdempotencyConflictError
} from "./store.js";

declare module "fastify" {
  interface FastifyRequest {
    rawBody: Buffer;
  }
}

const providerSchema = z.enum(["mtn", "airtel", "interswitch"]);
const phoneSchema = z.string().regex(/^\+256[0-9]{9}$/, "Use a normalized Uganda number");
const referenceSchema = z.string().regex(/^[A-Za-z0-9_-]{8,96}$/);

const collectionSchema = z.object({
  referenceId: referenceSchema,
  amountUgx: z.number().int().positive(),
  payerMsisdn: phoneSchema,
  currency: z.literal("UGX"),
  description: z.string().max(120).optional()
});

const disbursementSchema = z.object({
  referenceId: referenceSchema,
  amountUgx: z.number().int().positive(),
  payeeMsisdn: phoneSchema,
  currency: z.literal("UGX"),
  description: z.string().max(120).optional()
});

const smsSchema = z.object({
  referenceId: referenceSchema,
  provider: z.enum(["africastalking", "egosms"]),
  recipientMsisdn: phoneSchema,
  message: z.string().min(1).max(800)
});

const app = Fastify({
  logger: {
    level: config.LOG_LEVEL,
    redact: [
      "req.headers.x-internal-secret",
      "req.headers.x-internal-signature",
      "req.headers.authorization",
      "req.headers.cookie",
      "req.body",
      "res.headers.set-cookie"
    ]
  },
  bodyLimit: 65536,
  requestTimeout: 15000,
  trustProxy: false
});

app.removeContentTypeParser("application/json");
app.addContentTypeParser("application/json", { parseAs: "buffer" }, (request, body, done) => {
  const raw = body as Buffer;
  request.rawBody = raw;
  try {
    done(null, JSON.parse(raw.toString("utf8")));
  } catch {
    done(new Error("Invalid JSON"), undefined);
  }
});

await app.register(helmet, { global: true });
await app.register(rateLimit, {
  global: true,
  max: 60,
  timeWindow: "1 minute",
  hook: "onRequest"
});

function headerValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

async function requireInternal(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void | FastifyReply> {
  const timestamp = headerValue(request.headers["x-internal-timestamp"]);
  const nonce = headerValue(request.headers["x-internal-nonce"]);
  const valid = verifyInternalSignature({
    suppliedSecret: headerValue(request.headers["x-internal-secret"]),
    expectedSecret: config.INTERNAL_SECRET,
    signature: headerValue(request.headers["x-internal-signature"]),
    timestamp,
    nonce,
    method: request.method,
    url: request.url,
    rawBody: request.rawBody ?? Buffer.alloc(0),
    hmacSecret: config.INTERNAL_HMAC_SECRET,
    clockSkewSeconds: config.INTERNAL_AUTH_CLOCK_SKEW_SECONDS
  });

  if (!valid) return reply.code(401).send({ error: "unauthorized" });

  const inserted = await consumeNonce(
    nonce,
    new Date(Date.now() + config.INTERNAL_AUTH_CLOCK_SKEW_SECONDS * 2000)
  );
  if (!inserted) return reply.code(401).send({ error: "replayed_request" });
}

app.get("/healthz", async () => ({
  status: "ok",
  service: "otya-ug-payment-connector",
  providers: providerReadiness()
}));

app.get("/readyz", async (_request, reply) => {
  try {
    await checkDatabase();
    return { status: "ready" };
  } catch {
    return reply.code(503).send({ status: "not_ready" });
  }
});

async function registerPaymentRoute(kind: "collection" | "disbursement"): Promise<void> {
  const path = kind === "collection" ? "/api/collect/:provider" : "/api/disburse/:provider";
  app.post(path, { preHandler: requireInternal }, async (request, reply) => {
    const providerResult = providerSchema.safeParse((request.params as { provider: string }).provider);
    if (!providerResult.success) return reply.code(404).send({ error: "provider_not_found" });

    if (kind === "collection" && !config.PAYMENT_COLLECTIONS_ENABLED) {
      return reply.code(503).send({ error: "collections_disabled" });
    }
    if (kind === "disbursement" && !config.PAYMENT_DISBURSEMENTS_ENABLED) {
      return reply.code(503).send({ error: "disbursements_disabled" });
    }

    const parsed = (kind === "collection" ? collectionSchema : disbursementSchema).safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "invalid_request",
        fields: parsed.error.issues.map((issue) => issue.path.join("."))
      });
    }

    const body = parsed.data;
    const maximum = kind === "collection" ? config.MAX_COLLECTION_UGX : config.MAX_DISBURSEMENT_UGX;
    if (body.amountUgx > maximum) return reply.code(422).send({ error: "amount_limit_exceeded" });

    try {
      const adapter = getAcceptedAdapter(providerResult.data);
      if (kind === "disbursement") {
        const payee = "payeeMsisdn" in body ? body.payeeMsisdn : "";
        const validation = await adapter.validatePayee(payee);
        if (!validation.eligible) return reply.code(422).send({ error: "payee_not_eligible" });
      }

      const result = await createOperation({
        referenceId: body.referenceId,
        kind,
        provider: providerResult.data,
        amountUgx: body.amountUgx,
        payload: body
      });
      return reply.code(result.duplicate ? 200 : 202).send({
        referenceId: result.operation.reference_id,
        status: result.operation.status,
        duplicate: result.duplicate
      });
    } catch (error) {
      if (error instanceof IdempotencyConflictError) {
        return reply.code(409).send({ error: "reference_conflict" });
      }
      if (error instanceof Error && error.name === "ProviderAdapterNotAcceptedError") {
        return reply.code(503).send({ error: "provider_not_accepted_for_execution" });
      }
      request.log.error({ errorCode: "operation_accept_failed" }, "Operation could not be accepted");
      return reply.code(503).send({ error: "temporarily_unavailable" });
    }
  });
}

await registerPaymentRoute("collection");
await registerPaymentRoute("disbursement");

app.post("/api/notify/sms", { preHandler: requireInternal }, async (request, reply) => {
  if (!config.SMS_ENABLED) return reply.code(503).send({ error: "sms_disabled" });
  const parsed = smsSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

  try {
    assertMessagingAdapterAccepted(parsed.data.provider);
    const result = await createOperation({
      referenceId: parsed.data.referenceId,
      kind: "sms",
      provider: parsed.data.provider,
      payload: parsed.data
    });
    return reply.code(result.duplicate ? 200 : 202).send({
      referenceId: result.operation.reference_id,
      status: result.operation.status,
      duplicate: result.duplicate
    });
  } catch (error) {
    if (error instanceof IdempotencyConflictError) {
      return reply.code(409).send({ error: "reference_conflict" });
    }
    if (error instanceof Error && error.name === "ProviderAdapterNotAcceptedError") {
      return reply.code(503).send({ error: "sms_provider_not_accepted" });
    }
    request.log.error({ errorCode: "sms_accept_failed" }, "SMS could not be accepted");
    return reply.code(503).send({ error: "temporarily_unavailable" });
  }
});

app.get("/api/operations/:referenceId", { preHandler: requireInternal }, async (request, reply) => {
  const referenceId = (request.params as { referenceId: string }).referenceId;
  if (!referenceSchema.safeParse(referenceId).success) return reply.code(400).send({ error: "invalid_reference" });
  const operation = await getOperation(referenceId);
  if (!operation) return reply.code(404).send({ error: "not_found" });
  return { operation };
});

function webhookConfig(provider: "mtn" | "airtel" | "interswitch") {
  if (provider === "mtn") return { mode: config.WEBHOOK_MTN_MODE, secret: config.WEBHOOK_MTN_SECRET };
  if (provider === "airtel") return { mode: config.WEBHOOK_AIRTEL_MODE, secret: config.WEBHOOK_AIRTEL_SECRET };
  return { mode: config.WEBHOOK_INTERSWITCH_MODE, secret: config.WEBHOOK_INTERSWITCH_SECRET };
}

function extractReference(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const nested = root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : {};
  const candidate = root.referenceId ?? root.externalId ?? root.transactionReference ??
    nested.referenceId ?? nested.merchantReference ?? nested.transactionReference;
  return typeof candidate === "string" && referenceSchema.safeParse(candidate).success ? candidate : null;
}

async function receiveWebhook(
  provider: "mtn" | "airtel" | "interswitch",
  request: FastifyRequest,
  reply: FastifyReply
): Promise<unknown> {
  const authentication = webhookConfig(provider);
  const rawBody = request.rawBody ?? Buffer.alloc(0);

  if (authentication.mode === "disabled") {
    return reply.code(503).send({ error: "webhook_not_configured" });
  }
  if (!verifyWebhookHmac(rawBody, headerValue(request.headers["x-provider-signature"]), authentication.secret)) {
    return reply.code(401).send({ error: "invalid_webhook_authentication" });
  }

  // Do not log raw personal/financial payloads. Store encrypted evidence and a digest.
  // The worker must query provider status before any result is sent to OEnd/Opoint.
  const saved = await storeWebhook({
    provider,
    referenceId: extractReference(request.body),
    payloadHash: sha256(rawBody),
    encryptedPayload: encryptJson(request.body),
    authenticationMode: authentication.mode
  });
  request.log.info({ provider, payloadHash: sha256(rawBody), duplicate: saved.duplicate }, "Provider callback received");
  return reply.code(202).send({ accepted: true, duplicate: saved.duplicate });
}

app.post("/webhooks/mtn", async (request, reply) => receiveWebhook("mtn", request, reply));
app.post("/webhooks/airtel", async (request, reply) => receiveWebhook("airtel", request, reply));
app.post("/webhooks/interswitch", async (request, reply) => receiveWebhook("interswitch", request, reply));

app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
  request.log.error({ errorCode: "request_failed", statusCode: error.statusCode ?? 500 });
  reply.code(error.statusCode && error.statusCode < 500 ? error.statusCode : 500).send({ error: "request_failed" });
});

async function shutdown(): Promise<void> {
  await app.close();
  await pool.end();
}

process.once("SIGINT", () => void shutdown().then(() => process.exit(0)));
process.once("SIGTERM", () => void shutdown().then(() => process.exit(0)));

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch {
  app.log.error({ errorCode: "server_start_failed" }, "Connector failed to start");
  await shutdown();
  process.exit(1);
}
