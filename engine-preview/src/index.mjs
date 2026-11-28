const STATUS_PATH = "/_internal/engine/status";
const MAX_TOKEN_LENGTH = 512;
const REQUIRED_CAPABILITIES = [
  "application.registry",
  "http.capabilities",
  "http.health",
  "http.version",
  "static.assets",
];

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    },
  });
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  if (left.length > MAX_TOKEN_LENGTH || right.length > MAX_TOKEN_LENGTH) return false;

  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

async function readBoundedText(response, maxLength = 256) {
  if (!(response instanceof Response) || !response.ok || !response.body) return null;

  // Reject an obviously oversized response before reading it. Content-Length
  // is only a hint; the streaming byte counter below remains authoritative.
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) return null;
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength > maxLength) return null;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > maxLength) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    try {
      await reader.cancel();
    } catch {
      // Preserve the original bounded-read failure.
    }
    return null;
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) return null;

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let value;
  try {
    value = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }

  if ([...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 && character !== "\n" && character !== "\r" && character !== "\t";
  })) {
    return null;
  }
  return value;
}

async function readBoundedJson(response, maxLength = 2048) {
  const value = await readBoundedText(response, maxLength);
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isCompatibleEngine(version, manifest) {
  return (
    manifest?.engine === "otya-engine" &&
    manifest.version === version &&
    manifest.application_api_version === 1 &&
    manifest.host === "cloudflare-workers-wasm" &&
    Array.isArray(manifest.capabilities) &&
    REQUIRED_CAPABILITIES.every((capability) => manifest.capabilities.includes(capability))
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== STATUS_PATH) {
      return jsonResponse({ error: "not_found" }, 404);
    }
    if (request.method !== "GET") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }

    const expectedToken = env.ENGINE_PREVIEW_TOKEN;
    if (
      typeof expectedToken !== "string" ||
      expectedToken.length < 32 ||
      expectedToken.length > MAX_TOKEN_LENGTH ||
      expectedToken.trim() !== expectedToken
    ) {
      return jsonResponse({ error: "preview_not_configured" }, 503);
    }

    const authorization = request.headers.get("authorization") || "";
    const providedToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!constantTimeEqual(providedToken, expectedToken)) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }

    if (!env.OTYA_ENGINE || typeof env.OTYA_ENGINE.fetch !== "function") {
      return jsonResponse({ error: "engine_binding_unavailable" }, 503);
    }

    try {
      const [healthResponse, versionResponse, capabilitiesResponse] = await Promise.all([
        env.OTYA_ENGINE.fetch("https://otya-engine.internal/health"),
        env.OTYA_ENGINE.fetch("https://otya-engine.internal/version"),
        env.OTYA_ENGINE.fetch("https://otya-engine.internal/capabilities"),
      ]);
      const [health, version, manifest] = await Promise.all([
        readBoundedText(healthResponse),
        readBoundedText(versionResponse, 64),
        readBoundedJson(capabilitiesResponse),
      ]);

      if (
        !health ||
        !health.startsWith("ok") ||
        !health.includes("runtime=cloudflare-workers-wasm") ||
        !version ||
        !/^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?$/.test(version.trim()) ||
        !isCompatibleEngine(version.trim(), manifest)
      ) {
        return jsonResponse({ error: "engine_contract_mismatch" }, 502);
      }

      return jsonResponse({
        status: "ready",
        integration: "oend-engine-preview",
        engine: {
          status: "ok",
          runtime: manifest.host,
          version: version.trim(),
          applicationApiVersion: manifest.application_api_version,
          capabilities: REQUIRED_CAPABILITIES,
        },
      });
    } catch {
      return jsonResponse({ error: "engine_unavailable" }, 502);
    }
  },
};
