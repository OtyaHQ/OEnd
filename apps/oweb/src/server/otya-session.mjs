export const ACCESS_COOKIE = "__Host-otya_access";
export const REFRESH_COOKIE = "__Host-otya_refresh";

const ACCESS_MAX_AGE = 15 * 60;
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60;
const SERVICE_TIMEOUT_MS = 8_000;

const isRecord = value =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function jsonResponse(body, status = 200, headersInit = undefined) {
  const headers = new Headers(headersInit);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "private, no-store, max-age=0");
  headers.set("pragma", "no-cache");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "same-origin");
  headers.set("content-security-policy", "default-src 'none'; frame-ancestors 'none'");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=()");
  return new Response(JSON.stringify(body), { status, headers });
}

export function hasSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function readCookie(request, name) {
  const cookieHeader = request.headers.get("cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return "";
    }
  }
  return "";
}

export function appendSessionCookies(headers, accessToken, refreshToken) {
  headers.append(
    "set-cookie",
    `${ACCESS_COOKIE}=${encodeURIComponent(accessToken)}; Path=/; Max-Age=${ACCESS_MAX_AGE}; Secure; HttpOnly; SameSite=Lax`,
  );
  headers.append(
    "set-cookie",
    `${REFRESH_COOKIE}=${encodeURIComponent(refreshToken)}; Path=/; Max-Age=${REFRESH_MAX_AGE}; Secure; HttpOnly; SameSite=Lax`,
  );
}

export function appendClearedSessionCookies(headers) {
  const expires = "Thu, 01 Jan 1970 00:00:00 GMT";
  headers.append(
    "set-cookie",
    `${ACCESS_COOKIE}=; Path=/; Max-Age=0; Expires=${expires}; Secure; HttpOnly; SameSite=Lax`,
  );
  headers.append(
    "set-cookie",
    `${REFRESH_COOKIE}=; Path=/; Max-Age=0; Expires=${expires}; Secure; HttpOnly; SameSite=Lax`,
  );
}

export async function readJsonBody(request, maxBytes = 2_048) {
  const contentType = (request.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return { error: "json_content_type_required", status: 415 };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredLength = Number(contentLength);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) {
      return { error: "invalid_request_body", status: 400 };
    }
    if (declaredLength > maxBytes) {
      return { error: "request_too_large", status: 413 };
    }
  }

  const chunks = [];
  let totalBytes = 0;
  if (request.body) {
    let reader;
    try {
      reader = request.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          return { error: "request_too_large", status: 413 };
        }
        chunks.push(value);
      }
    } catch {
      return { error: "invalid_request_body", status: 400 };
    } finally {
      reader?.releaseLock();
    }
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let raw;
  try {
    raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { error: "invalid_request_body", status: 400 };
  }

  try {
    const value = JSON.parse(raw);
    if (!isRecord(value)) return { error: "invalid_json_object", status: 400 };
    return { value };
  } catch {
    return { error: "invalid_json", status: 400 };
  }
}

export async function readBoundedResponseText(response, maxBytes = 65_536) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError("maxBytes must be a positive safe integer");
  }

  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^[0-9]+$/.test(contentLength)) return null;
    const declaredBytes = Number(contentLength);
    if (!Number.isSafeInteger(declaredBytes) || declaredBytes > maxBytes) {
      try {
        await response.body?.cancel();
      } catch {}
      return null;
    }
  }

  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {});
    return null;
  } finally {
    reader.releaseLock();
  }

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

async function readJson(response) {
  const text = await readBoundedResponseText(response, 65_536);
  if (text === null) return {};
  try {
    const value = JSON.parse(text);
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

async function bindingFetch(binding, url, init) {
  if (!binding || typeof binding.fetch !== "function") {
    throw new Error("service_binding_unavailable");
  }
  return binding.fetch(new Request(url, {
    ...init,
    signal: AbortSignal.timeout(SERVICE_TIMEOUT_MS),
  }));
}

async function verifyAccessToken(oid, accessToken) {
  const response = await bindingFetch(oid, "https://auth/auth/verify", {
    method: "GET",
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
    },
  });
  return { response, body: await readJson(response) };
}

async function refreshAccessToken(oid, refreshToken) {
  const response = await bindingFetch(oid, "https://auth/auth/refresh", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  if (!response.ok) {
    return { kind: [401, 403].includes(response.status) ? "invalid" : "transient" };
  }

  const body = await readJson(response);
  if (typeof body.access_token !== "string" || body.access_token.length === 0) {
    return { kind: "transient" };
  }
  return { kind: "success", accessToken: body.access_token };
}

export async function getOtyaSession(request, env) {
  const cookieHeaders = new Headers();
  const oid = env?.OID;
  const opoint = env?.OPOINT_API;
  if (!oid?.fetch || !opoint?.fetch) {
    return {
      error: "service_bindings_unavailable",
      status: 503,
      cookieHeaders,
    };
  }

  const refreshToken = readCookie(request, REFRESH_COOKIE);
  let accessToken = readCookie(request, ACCESS_COOKIE);
  let verified = null;

  if (accessToken) {
    try {
      verified = await verifyAccessToken(oid, accessToken);
    } catch {
      return { error: "identity_service_unavailable", status: 503, cookieHeaders };
    }
  }

  if (!verified || !verified.response.ok) {
    if (verified && ![401, 403].includes(verified.response.status)) {
      return { error: "identity_service_unavailable", status: 503, cookieHeaders };
    }
    if (!refreshToken) {
      if (accessToken) appendClearedSessionCookies(cookieHeaders);
      return { authenticated: false, cookieHeaders };
    }

    try {
      const refreshed = await refreshAccessToken(oid, refreshToken);
      if (refreshed.kind === "transient") {
        return { error: "identity_service_unavailable", status: 503, cookieHeaders };
      }
      if (refreshed.kind === "invalid") {
        appendClearedSessionCookies(cookieHeaders);
        return { authenticated: false, cookieHeaders };
      }

      accessToken = refreshed.accessToken;
      verified = await verifyAccessToken(oid, accessToken);
      if (!verified.response.ok) {
        if (![401, 403].includes(verified.response.status)) {
          return { error: "identity_service_unavailable", status: 503, cookieHeaders };
        }
        appendClearedSessionCookies(cookieHeaders);
        return { authenticated: false, cookieHeaders };
      }
      appendSessionCookies(cookieHeaders, accessToken, refreshToken);
    } catch {
      return { error: "identity_service_unavailable", status: 503, cookieHeaders };
    }
  }

  const userId = typeof verified.body.user_id === "string" ? verified.body.user_id : "";
  const email = typeof verified.body.email === "string" ? verified.body.email : "";
  if (!userId || !email || verified.body.email_verified !== true) {
    appendClearedSessionCookies(cookieHeaders);
    return { authenticated: false, cookieHeaders };
  }

  try {
    const membershipResponse = await bindingFetch(opoint, "https://opoint/v1/me", {
      method: "GET",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
    });
    if (!membershipResponse.ok) {
      return {
        error: membershipResponse.status >= 500
          ? "company_service_unavailable"
          : "company_membership_lookup_failed",
        status: membershipResponse.status >= 500 ? 503 : membershipResponse.status,
        cookieHeaders,
      };
    }

    const membershipBody = await readJson(membershipResponse);
    const responseData = membershipBody.data;
    if (!isRecord(responseData) || responseData.userId !== userId || !Array.isArray(responseData.memberships)
      || !responseData.memberships.every(member => isRecord(member)
        && typeof member.company_id === "string" && member.company_id.length > 0
        && typeof member.role_key === "string" && typeof member.status === "string"
        && typeof member.company_status === "string")) {
      return { error: "company_membership_response_invalid", status: 502, cookieHeaders };
    }
    const memberships = responseData.memberships
      .filter(member => member.status === "ACTIVE" && ["ACTIVE", "SETUP"].includes(member.company_status))
      .map(({ company_id, company_name, company_status, role_key, status, branch_id, branch_name }) => ({
        company_id, company_name, company_status, role_key, status, branch_id, branch_name,
      }));

    return {
      authenticated: true,
      session: {
        identity: { userId, email, emailVerified: true },
        memberships,
        accessToken,
        refreshToken,
        cookieHeaders,
      },
    };
  } catch {
    return { error: "company_service_unavailable", status: 503, cookieHeaders };
  }
}
