const TRACE_URL = "https://www.cloudflare.com/cdn-cgi/trace";
const EGRESS_PATH = "/internal/egress-check";
const MAX_TOKEN_LENGTH = 512;
const MAX_TRACE_BYTES = 2048;

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "pragma": "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex, nofollow",
      ...extraHeaders
    }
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

function isIpAddress(value) {
  if (typeof value !== "string" || value.length > 64) return false;

  if (value.includes(".")) {
    const parts = value.split(".");
    return parts.length === 4 && parts.every((part) =>
      /^\d{1,3}$/.test(part) && Number(part) <= 255
    );
  }

  // Cloudflare's trace endpoint can return IPv6. Keep this intentionally
  // restrictive: no zone identifiers, brackets, whitespace or delimiters.
  return value.includes(":") && /^[0-9a-f:]+$/i.test(value) && value.split(":").length >= 3;
}

async function readBoundedText(response, maximumBytes) {
  if (!(response instanceof Response) || !response.ok || !response.body) return null;

  const contentType = response.headers.get("content-type") || "";
  if (!/^text\/plain(?:\s*;|$)/i.test(contentType)) return null;

  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) return null;
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength > maximumBytes) return null;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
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

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function parseTrace(trace) {
  const values = new Map();
  for (const line of trace.split(/\r?\n/)) {
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    values.set(line.slice(0, separator), line.slice(separator + 1));
  }

  const sourceIp = values.get("ip") || "";
  const colo = values.get("colo") || null;
  if (!isIpAddress(sourceIp)) return null;
  if (colo !== null && !/^[A-Z0-9]{3,5}$/.test(colo)) return null;

  return { source_ip: sourceIp, colo };
}

async function handleEgressProbe(env) {
  if (typeof env.PROBE_TOKEN !== "string" ||
      env.PROBE_TOKEN.length < 32 ||
      env.PROBE_TOKEN.length > MAX_TOKEN_LENGTH ||
      !env.EGRESS ||
      typeof env.EGRESS.fetch !== "function") {
    return jsonResponse({ error: "probe_not_configured" }, 503);
  }

  const url = new URL(TRACE_URL);
  let upstream;
  try {
    // Only this fixed Cloudflare diagnostic URL is reachable through the
    // VPC binding. No caller-controlled host, path, query or headers are used.
    upstream = await env.EGRESS.fetch(url.toString(), {
      method: "GET",
      headers: { accept: "text/plain" },
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    return jsonResponse({ error: "egress_probe_failed" }, 502);
  }

  const trace = await readBoundedText(upstream, MAX_TRACE_BYTES);
  if (trace === null) return jsonResponse({ error: "invalid_probe_response" }, 502);

  const parsed = parseTrace(trace);
  if (!parsed) return jsonResponse({ error: "invalid_probe_response" }, 502);

  return jsonResponse({
    status: "ok",
    route: "workers-vpc-network",
    source_ip: parsed.source_ip,
    colo: parsed.colo,
    target: "www.cloudflare.com/cdn-cgi/trace",
    checked_at: new Date().toISOString()
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== EGRESS_PATH || url.search !== "") {
      return jsonResponse({ error: "not_found" }, 404);
    }

    if (request.method !== "GET") {
      return jsonResponse({ error: "method_not_allowed" }, 405, { allow: "GET" });
    }

    if (typeof env.PROBE_TOKEN !== "string" ||
        env.PROBE_TOKEN.length < 32 ||
        env.PROBE_TOKEN.length > MAX_TOKEN_LENGTH) {
      return jsonResponse({ error: "probe_not_configured" }, 503);
    }

    const supplied = request.headers.get("authorization") || "";
    const expected = `Bearer ${env.PROBE_TOKEN}`;
    if (!constantTimeEqual(supplied, expected)) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }

    return handleEgressProbe(env);
  }
};
