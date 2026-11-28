const STATUS_PATH = "/_internal/engine/status";
const MAX_TOKEN_LENGTH = 512;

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
  if (!(response instanceof Response) || !response.ok) return null;
  const value = await response.text();
  if (value.length === 0 || value.length > maxLength) return null;
  if ([...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 && character !== "\n" && character !== "\r" && character !== "\t";
  })) {
    return null;
  }
  return value;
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
      const [healthResponse, versionResponse] = await Promise.all([
        env.OTYA_ENGINE.fetch("https://otya-engine.internal/health"),
        env.OTYA_ENGINE.fetch("https://otya-engine.internal/version"),
      ]);
      const [health, version] = await Promise.all([
        readBoundedText(healthResponse),
        readBoundedText(versionResponse, 64),
      ]);

      if (
        !health ||
        !health.startsWith("ok") ||
        !health.includes("runtime=cloudflare-workers-wasm") ||
        !version ||
        !/^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?$/.test(version.trim())
      ) {
        return jsonResponse({ error: "engine_unhealthy" }, 502);
      }

      return jsonResponse({
        status: "ready",
        integration: "oend-engine-preview",
        engine: {
          status: "ok",
          runtime: "cloudflare-workers-wasm",
          version: version.trim(),
        },
      });
    } catch {
      return jsonResponse({ error: "engine_unavailable" }, 502);
    }
  },
};
