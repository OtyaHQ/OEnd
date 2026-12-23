import {
  REFRESH_COOKIE,
  appendClearedSessionCookies,
  appendSessionCookies,
  getOtyaSession,
  hasSameOrigin,
  jsonResponse,
  readBoundedResponseText,
  readCookie,
  readJsonBody,
} from "./server/otya-session.mjs";

const GENERIC_OTP_MESSAGE =
  "If an Otya account exists for that email, a sign-in code has been sent.";

const OPOINT_GET_ROUTES = new Map([
  ["/api/opoint/overview", "/v1/overview"],
  ["/api/opoint/branches", "/v1/branches"],
  ["/api/opoint/products", "/v1/products"],
  ["/api/opoint/staff", "/v1/staff"],
  ["/api/opoint/workforce/my-assignments", "/v1/me/work-assignments"],
]);

function validEmail(value) {
  return typeof value === "string"
    && value.length <= 254
    && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
}

function responseError(message, status = 400) {
  return jsonResponse({ ok: false, error: message }, status);
}

async function readUpstreamJson(response) {
  const text = await readBoundedResponseText(response, 65_536);
  if (text === null) return {};
  try {
    const body = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

async function handleOtpRequest(request, env) {
  if (!hasSameOrigin(request)) return responseError("same_origin_required", 403);
  const parsed = await readJsonBody(request);
  if ("error" in parsed) return responseError(parsed.error, parsed.status);

  const email = typeof parsed.value.email === "string"
    ? parsed.value.email.trim().toLowerCase()
    : "";
  if (!validEmail(email)) {
    return jsonResponse({ ok: true, message: GENERIC_OTP_MESSAGE }, 202);
  }
  if (!env?.OID?.fetch) return responseError("identity_service_unavailable", 503);

  try {
    const upstream = await env.OID.fetch(new Request("https://auth/auth/login/otp/request", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "cf-connecting-ip": request.headers.get("cf-connecting-ip") || "unknown",
      },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(8_000),
    }));

    if ([408, 425, 429].includes(upstream.status)) {
      return responseError("sign_in_rate_limited", 429);
    }
    if (upstream.status >= 500) {
      return responseError("identity_service_unavailable", 503);
    }
    return jsonResponse({ ok: true, message: GENERIC_OTP_MESSAGE }, 202);
  } catch {
    return responseError("identity_service_unavailable", 503);
  }
}

async function handleOtpVerify(request, env) {
  if (!hasSameOrigin(request)) return responseError("same_origin_required", 403);
  const parsed = await readJsonBody(request);
  if ("error" in parsed) return responseError(parsed.error, parsed.status);

  const email = typeof parsed.value.email === "string"
    ? parsed.value.email.trim().toLowerCase()
    : "";
  const code = typeof parsed.value.code === "string"
    ? parsed.value.code.trim().toUpperCase()
    : "";
  const totpCode = typeof parsed.value.totp_code === "string"
    ? parsed.value.totp_code.trim()
    : "";
  const recoveryCode = typeof parsed.value.recovery_code === "string"
    ? parsed.value.recovery_code.trim()
    : "";

  if (
    !validEmail(email)
    || !/^[A-Z][0-9]{4}$/.test(code)
    || (totpCode !== "" && !/^\d{6}$/.test(totpCode))
    || (recoveryCode !== "" && (recoveryCode.length > 128 || /[\u0000-\u001f\u007f]/.test(recoveryCode)))
    || (totpCode !== "" && recoveryCode !== "")
  ) {
    return responseError("invalid_or_expired_sign_in_code", 401);
  }
  if (!env?.OID?.fetch) return responseError("identity_service_unavailable", 503);

  try {
    const upstream = await env.OID.fetch(new Request("https://auth/auth/login/otp/verify", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "cf-connecting-ip": request.headers.get("cf-connecting-ip") || "unknown",
      },
      body: JSON.stringify({
        email,
        code,
        ...(totpCode ? { totp_code: totpCode } : {}),
        ...(recoveryCode ? { recovery_code: recoveryCode } : {}),
      }),
      signal: AbortSignal.timeout(8_000),
    }));

    const body = await readUpstreamJson(upstream);
    if (!upstream.ok) {
      if (upstream.status >= 500) {
        return responseError("identity_service_unavailable", 503);
      }
      if (["TWO_FACTOR_REQUIRED", "TWO_FACTOR_INVALID"].includes(body.code)) {
        return jsonResponse({ ok: false, code: body.code }, upstream.status);
      }
      if ([408, 425, 429].includes(upstream.status)) return responseError("sign_in_rate_limited", 429);
      return responseError("invalid_or_expired_sign_in_code", upstream.status);
    }

    const accessToken = typeof body.access_token === "string" ? body.access_token : "";
    const refreshToken = typeof body.refresh_token === "string" ? body.refresh_token : "";
    if (!accessToken || !refreshToken) {
      return responseError("identity_session_incomplete", 502);
    }

    const headers = new Headers();
    appendSessionCookies(headers, accessToken, refreshToken);
    return jsonResponse({ ok: true }, 200, headers);
  } catch {
    return responseError("identity_service_unavailable", 503);
  }
}

async function handleSession(request, env) {
  const result = await getOtyaSession(request, env);
  if ("error" in result) {
    return jsonResponse(
      { ok: false, authenticated: false, error: result.error },
      result.status,
      result.cookieHeaders,
    );
  }
  if (!result.authenticated) {
    return jsonResponse({ ok: true, authenticated: false }, 200, result.cookieHeaders);
  }

  return jsonResponse({
    ok: true,
    authenticated: true,
    user: result.session.identity,
    memberships: result.session.memberships,
    ...(env.ATLAS_BRANCH_MANAGEMENT_ENABLED==="true"?{branchManagementEnabled:true}:{}),
    ...(env.ATLAS_CATALOG_MANAGEMENT_ENABLED==="true"?{catalogManagementEnabled:true}:{}),
  }, 200, result.session.cookieHeaders);
}

async function handleLogout(request, env) {
  if (!hasSameOrigin(request)) return responseError("same_origin_required", 403);

  const refreshToken = readCookie(request, REFRESH_COOKIE);
  if (refreshToken) {
    if (!env?.OID?.fetch) return responseError("identity_service_unavailable", 503);
    try {
      const upstream = await env.OID.fetch(new Request("https://auth/auth/logout", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
        signal: AbortSignal.timeout(8_000),
      }));
      if (!upstream.ok && upstream.status !== 401) {
        return responseError("session_revocation_unavailable", 503);
      }
    } catch {
      return responseError("session_revocation_unavailable", 503);
    }
  }

  const headers = new Headers();
  appendClearedSessionCookies(headers);
  return jsonResponse({ ok: true }, 200, headers);
}

async function proxyOpointGet(request, env, targetPath) {
  const session = await getOtyaSession(request, env);
  if ("error" in session) {
    return jsonResponse({ ok: false, error: session.error }, session.status, session.cookieHeaders);
  }
  if (!session.authenticated) {
    return jsonResponse({ ok: false, error: "authentication_required" }, 401, session.cookieHeaders);
  }
  if (!env?.OPOINT_API?.fetch) {
    return jsonResponse({ ok: false, error: "company_service_unavailable" }, 503, session.session.cookieHeaders);
  }

  const params = new URL(request.url).searchParams;
  const cookieHeaders = session.session.cookieHeaders;
  const allowed = new Set(["companyId", ...(targetPath === "/v1/products" ? ["branchId", "q"] : targetPath === "/v1/staff" ? ["branchId"] : [])]);
  for (const key of params.keys()) {
    if (!allowed.has(key) || params.getAll(key).length !== 1 || params.get(key).length > 80) {
      return jsonResponse({ ok: false, error: "invalid_company_query" }, 400, cookieHeaders);
    }
  }
  const companyId = params.get("companyId");
  const membership = session.session.memberships.find(member => member.company_id === companyId);
  if (!membership) {
    return jsonResponse({ ok: false, error: "company_access_denied" }, 403, cookieHeaders);
  }
  if (["/v1/staff", "/v1/overview"].includes(targetPath) && !["OWNER", "ADMIN"].includes(membership.role_key)) {
    return jsonResponse({ ok: false, error: targetPath === "/v1/staff" ? "staff_directory_forbidden" : "management_overview_forbidden" }, 403, cookieHeaders);
  }
  const target = new URL(`https://opoint${targetPath}`);
  const assignments = targetPath === "/v1/me/work-assignments";
  if (!assignments) target.search = params.toString();
  try {
    const upstream = await env.OPOINT_API.fetch(new Request(target, {
      method: "GET",
      headers: {
        authorization: `Bearer ${session.session.accessToken}`,
        accept: "application/json",
      },
      signal: AbortSignal.timeout(8_000),
    }));
    const contentType = upstream.headers.get("content-type") || "";
    const body = await readBoundedResponseText(upstream, 2 * 1024 * 1024);
    if (body === null) {
      return jsonResponse(
        { ok: false, error: "company_response_too_large_or_invalid" },
        502,
        session.session.cookieHeaders,
      );
    }
    if (
      body.length > 0
      && !/^application\/(?:[a-z0-9.+-]+\+)?json(?:\s*;|$)/i.test(contentType)
    ) {
      return jsonResponse(
        { ok: false, error: "company_response_invalid_content_type" },
        502,
        session.session.cookieHeaders,
      );
    }
    // The self-service endpoint returns all companies for the subject. Limit
    // results to the selected, currently active company before browser exposure.
    if (assignments && upstream.ok) {
      let payload;
      try { payload = JSON.parse(body); } catch {}
      if (!Array.isArray(payload?.data) || !payload.data.every(row => row && typeof row.company_id === "string")) {
        return jsonResponse({ ok: false, error: "company_response_invalid" }, 502, cookieHeaders);
      }
      return jsonResponse({ data: payload.data.filter(row => row.company_id === companyId) }, 200, cookieHeaders);
    }
    const headers = new Headers(session.session.cookieHeaders);
    headers.set("cache-control", "private, no-store, max-age=0");
    headers.set("content-type", contentType || "application/json; charset=utf-8");
    headers.set("x-content-type-options", "nosniff");
    headers.set("referrer-policy", "same-origin");
    return new Response(body, { status: upstream.status, headers });
  } catch {
    return jsonResponse({ ok: false, error: "company_service_unavailable" }, 503, session.session.cookieHeaders);
  }
}

async function createBranch(request,env){
  if(env.ATLAS_BRANCH_MANAGEMENT_ENABLED!=="true")return responseError("route_not_found",404);
  if(!hasSameOrigin(request))return responseError("same_origin_required",403);
  const parsed=await readJsonBody(request);
  if("error" in parsed)return responseError(parsed.error,parsed.status);
  const {companyId,branchCode,name,reason}=parsed.value;
  if(![companyId,branchCode,name,reason].every(v=>typeof v==="string")||Object.keys(parsed.value).some(k=>!["companyId","branchCode","name","reason"].includes(k)))return responseError("invalid_branch_request");
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[A-Za-z0-9._:-]{8,128}$/.test(key))return responseError("idempotency_key_required");
  const result=await getOtyaSession(request,env);
  if("error" in result)return jsonResponse({ok:false,error:result.error},result.status,result.cookieHeaders);
  if(!result.authenticated)return jsonResponse({ok:false,error:"authentication_required"},401,result.cookieHeaders);
  const session=result.session;
  if(!session.memberships.some(m=>m.company_id===companyId&&["OWNER","ADMIN"].includes(m.role_key)))return jsonResponse({ok:false,error:"company_access_denied"},403,session.cookieHeaders);
  try{
    const upstream=await env.OPOINT_API.fetch(new Request("https://opoint/v1/branches",{method:"POST",headers:{
      "authorization":"Bearer "+session.accessToken,"content-type":"application/json","x-company-id":companyId,"idempotency-key":key},
      body:JSON.stringify({branchCode,name,reason}),signal:AbortSignal.timeout(8000)}));
    const text=await readBoundedResponseText(upstream,65536);
    if(text===null)return jsonResponse({ok:false,error:"company_response_invalid"},502,session.cookieHeaders);
    return jsonResponse(JSON.parse(text),upstream.status,session.cookieHeaders);
  }catch{return jsonResponse({ok:false,error:"company_service_unavailable"},503,session.cookieHeaders);}
}

// Synthetic catalog changes only. SKU uniqueness is the backend guard; no
// automatic retries, stock adjustment, financial posting or price changes.
async function createProduct(request,env){
  if(env.ATLAS_CATALOG_MANAGEMENT_ENABLED!=="true")return responseError("route_not_found",404);
  if(!hasSameOrigin(request))return responseError("same_origin_required",403);
  const parsed=await readJsonBody(request);
  if("error" in parsed)return responseError(parsed.error,parsed.status);
  const {companyId,sku,name,costAmount,sellingAmount,unitOfMeasure}=parsed.value;
  if(Object.keys(parsed.value).some(k=>!["companyId","sku","name","costAmount","sellingAmount","unitOfMeasure"].includes(k))||
    ![companyId,sku,name,unitOfMeasure].every(v=>typeof v==="string")||
    ![costAmount,sellingAmount].every(n=>Number.isSafeInteger(n)&&n>=0))return responseError("invalid_product_request");
  const result=await getOtyaSession(request,env);
  if("error" in result)return jsonResponse({ok:false,error:result.error},result.status,result.cookieHeaders);
  if(!result.authenticated)return jsonResponse({ok:false,error:"authentication_required"},401,result.cookieHeaders);
  const session=result.session;
  if(!session.memberships.some(m=>m.company_id===companyId&&["OWNER","ADMIN"].includes(m.role_key)))return jsonResponse({ok:false,error:"company_access_denied"},403,session.cookieHeaders);
  try{
    const upstream=await env.OPOINT_API.fetch(new Request("https://opoint/v1/products",{method:"POST",headers:{
      authorization:"Bearer "+session.accessToken,"content-type":"application/json","x-company-id":companyId},
      body:JSON.stringify({sku,name,costAmount,sellingAmount,unitOfMeasure}),signal:AbortSignal.timeout(8000)}));
    const text=await readBoundedResponseText(upstream,65536);
    if(text===null)return jsonResponse({ok:false,error:"company_response_invalid"},502,session.cookieHeaders);
    return jsonResponse(JSON.parse(text),upstream.status,session.cookieHeaders);
  }catch{return jsonResponse({ok:false,error:"company_service_unavailable"},503,session.cookieHeaders);}
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (method === "GET" && url.pathname === "/api/session") {
      return handleSession(request, env);
    }
    if (method === "POST" && url.pathname === "/api/auth/otp/request") {
      return handleOtpRequest(request, env);
    }
    if (method === "POST" && url.pathname === "/api/auth/otp/verify") {
      return handleOtpVerify(request, env);
    }
    if (method === "POST" && url.pathname === "/api/logout") {
      return handleLogout(request, env);
    }
    if (method === "POST" && url.pathname === "/api/opoint/branches") return createBranch(request,env);
    if (method === "POST" && url.pathname === "/api/opoint/products") return createProduct(request,env);
    if (method === "GET" && OPOINT_GET_ROUTES.has(url.pathname)) {
      return proxyOpointGet(request, env, OPOINT_GET_ROUTES.get(url.pathname));
    }
    if (url.pathname.startsWith("/api/")) {
      return responseError("route_not_found", 404);
    }

    if (!env?.ASSETS?.fetch) {
      return responseError("static_assets_unavailable", 503);
    }
    return env.ASSETS.fetch(request);
  },
};
