import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/worker.mjs";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
} from "../src/server/otya-session.mjs";

const ORIGIN = "https://workspace.example.test";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function createEnvironment(options = {}) {
  const calls = [];
  let validAccessToken = options.accessToken || "access-valid";
  let refreshStatus = options.refreshStatus || 200;

  const oid = {
    async fetch(request) {
      const url = new URL(request.url);
      const body = request.method === "POST"
        ? await request.clone().json().catch(() => ({}))
        : {};

      calls.push({ service: "oid", url: url.pathname, method: request.method, body, headers: request.headers });

      if (url.pathname === "/auth/login/otp/request") {
        return jsonResponse({ ok: true }, 202);
      }
      if (url.pathname === "/auth/login/otp/verify") {
        if (options.otpFailure) return jsonResponse(options.otpFailure, 403);
        return jsonResponse({
          access_token: "access-valid",
          refresh_token: "refresh-valid",
          user_id: "must-not-be-returned",
        });
      }
      if (url.pathname === "/auth/verify") {
        if (options.verifyStatus) return jsonResponse({ error: "temporary" }, options.verifyStatus);
        const supplied = request.headers.get("authorization");
        if (supplied !== `Bearer ${validAccessToken}`) {
          return jsonResponse({ error: "invalid_token" }, 401);
        }
        return jsonResponse({
          user_id: "user-100",
          email: "staff@example.test",
          email_verified: true,
        });
      }
      if (url.pathname === "/auth/refresh") {
        if (refreshStatus !== 200) return jsonResponse({ error: "temporary" }, refreshStatus);
        validAccessToken = "access-refreshed";
        return jsonResponse({ access_token: validAccessToken });
      }
      if (url.pathname === "/auth/logout") {
        assert.equal(body.refresh_token, "refresh-valid");
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: "not_found" }, 404);
    },
  };

  const opoint = {
    async fetch(request) {
      const url = new URL(request.url);
      calls.push({
        service: "opoint",
        url: url.pathname,
        method: request.method,
        authorization: request.headers.get("authorization"),
        search: url.search,
      });
      if (url.pathname === "/v1/me") {
        if (options.membershipResponse) return options.membershipResponse;
        return jsonResponse({
          data: {
            userId: "user-100",
            memberships: [{
              company_id: "company-1",
              company_name: "Example Company",
              company_status: "ACTIVE",
              role_key: "OWNER",
              status: "ACTIVE",
            }],
          },
        });
      }
      if (url.pathname === "/v1/me/work-assignments") {
        return jsonResponse({ data: [{
          id: "assignment-1",
          company_id: "company-1",
          branch_id: "branch-1",
          work_area: "RETAIL",
        }, { id: "other", company_id: "company-2" }] });
      }
      if (url.pathname === "/v1/products") {
        if (options.opointProductsResponse) return options.opointProductsResponse;
        return jsonResponse({ data: [{ id: "product-1", name: "Test product" }] });
      }
      if (url.pathname === "/v1/branches") {
        return jsonResponse({ data: [] });
      }
      return jsonResponse({ error: "not_found" }, 404);
    },
  };

  return {
    calls,
    env: {
      OID: oid,
      OPOINT_API: opoint,
      ASSETS: {
        async fetch(request) {
          return new Response(`static:${new URL(request.url).pathname}`);
        },
      },
    },
    setRefreshStatus(status) {
      refreshStatus = status;
    },
  };
}

function post(path, body, options = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(options.origin === undefined ? { origin: ORIGIN } : { origin: options.origin }),
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function sessionRequest(cookie = "") {
  return new Request(`${ORIGIN}/api/session`, {
    headers: cookie ? { cookie } : {},
  });
}

test("same-origin OTP request uses OID and returns a non-enumerating response", async () => {
  const { env, calls } = createEnvironment();
  const response = await worker.fetch(
    post("/api/auth/otp/request", { email: " STAFF@example.test " }),
    env,
  );

  assert.equal(response.status, 202);
  assert.equal((await response.json()).message.startsWith("If an Otya account exists"), true);
  assert.equal(calls.filter(call => call.url === "/auth/login/otp/request").length, 1);
  assert.equal(calls.find(call => call.url === "/auth/login/otp/request").body.email, "staff@example.test");
});

test("invalid Origin and non-JSON bodies are rejected before calling OID", async () => {
  const { env, calls } = createEnvironment();
  const wrongOrigin = await worker.fetch(
    post("/api/auth/otp/request", { email: "staff@example.test" }, { origin: "https://attacker.example" }),
    env,
  );
  assert.equal(wrongOrigin.status, 403);

  const nonJson = await worker.fetch(new Request(`${ORIGIN}/api/auth/otp/request`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "text/plain" },
    body: "email=staff@example.test",
  }), env);
  assert.equal(nonJson.status, 415);
  assert.equal(calls.length, 0);
});

test("oversized JSON bodies are rejected while streaming before contacting OID", async () => {
  const { env, calls } = createEnvironment();
  const response = await worker.fetch(
    post("/api/auth/otp/request", { email: "x".repeat(3_000) }),
    env,
  );
  assert.equal(response.status, 413);
  assert.equal((await response.json()).error, "request_too_large");
  assert.equal(calls.length, 0);
});

test("OTP verification stores tokens only in Secure HttpOnly host cookies", async () => {
  const { env, calls } = createEnvironment();
  const response = await worker.fetch(
    post("/api/auth/otp/verify", {
      email: "staff@example.test",
      code: "A1234",
      totp_code: "123456",
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  const cookies = response.headers.get("set-cookie") || "";
  assert.match(cookies, new RegExp(ACCESS_COOKIE));
  assert.match(cookies, new RegExp(REFRESH_COOKIE));
  assert.match(cookies, /Secure/);
  assert.match(cookies, /HttpOnly/);
  assert.match(cookies, /SameSite=Lax/);

  const verify = calls.find(call => call.url === "/auth/login/otp/verify");
  assert.equal(verify.body.totp_code, "123456");
  assert.equal(verify.body.refresh_token, undefined);
});

test("session endpoint verifies OID and returns Opoint memberships without bearer tokens", async () => {
  const { env, calls } = createEnvironment();
  const response = await worker.fetch(
    sessionRequest(`${ACCESS_COOKIE}=access-valid; ${REFRESH_COOKIE}=refresh-valid`),
    env,
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.authenticated, true);
  assert.equal(body.user.email, "staff@example.test");
  assert.equal(body.memberships[0].company_name, "Example Company");
  assert.equal(body.memberships[0].role_key, "OWNER");
  assert.equal(JSON.stringify(body).includes("access-valid"), false);
  assert.equal(JSON.stringify(body).includes("refresh-valid"), false);
  assert.ok(calls.some(call => call.service === "opoint" && call.url === "/v1/me"));
});

test("expired access cookie refreshes without erasing the refresh cookie", async () => {
  const { env } = createEnvironment();
  const response = await worker.fetch(
    sessionRequest(`${ACCESS_COOKIE}=access-expired; ${REFRESH_COOKIE}=refresh-valid`),
    env,
  );

  assert.equal(response.status, 200);
  assert.equal((await response.json()).authenticated, true);
  const cookies = response.headers.get("set-cookie") || "";
  assert.match(cookies, /access-refreshed/);
  assert.match(cookies, /refresh-valid/);
});

test("temporary OID refresh failure preserves existing cookies for retry", async () => {
  const { env } = createEnvironment({ accessToken: "access-valid", refreshStatus: 503 });
  const response = await worker.fetch(
    sessionRequest(`${ACCESS_COOKIE}=access-expired; ${REFRESH_COOKIE}=refresh-valid`),
    env,
  );

  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "identity_service_unavailable");
  assert.equal(response.headers.get("set-cookie"), null);
});

test("logout revokes the OID refresh token before clearing both cookies", async () => {
  const { env, calls } = createEnvironment();
  const response = await worker.fetch(
    post("/api/logout", {}, {
      cookie: `${ACCESS_COOKIE}=access-valid; ${REFRESH_COOKIE}=refresh-valid`,
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.ok(calls.some(call => call.url === "/auth/logout" && call.body.refresh_token === "refresh-valid"));
  const cookies = response.headers.get("set-cookie") || "";
  assert.match(cookies, /Max-Age=0/);
  assert.match(cookies, new RegExp(ACCESS_COOKIE));
  assert.match(cookies, new RegExp(REFRESH_COOKIE));
});

test("Opoint BFF exposes only allowlisted read routes and adds the bearer token server-side", async () => {
  const { env, calls } = createEnvironment();
  const response = await worker.fetch(new Request(`${ORIGIN}/api/opoint/products?companyId=company-1&q=test`, {
    headers: { cookie: `${ACCESS_COOKIE}=access-valid; ${REFRESH_COOKIE}=refresh-valid` },
  }), env);

  assert.equal(response.status, 200);
  assert.equal((await response.json()).data[0].name, "Test product");
  const productCall = calls.find(call => call.service === "opoint" && call.url === "/v1/products");
  assert.equal(productCall.authorization, "Bearer access-valid");
  assert.equal(productCall.search, "?companyId=company-1&q=test");

  const arbitrary = await worker.fetch(new Request(`${ORIGIN}/api/opoint/admin/secrets`), env);
  assert.equal(arbitrary.status, 404);
  assert.equal(calls.some(call => call.url === "/v1/admin/secrets"), false);
});

test("workforce my-assignments BFF route uses Opoint's canonical self-service endpoint", async () => {
  const { env, calls } = createEnvironment();
  const response = await worker.fetch(new Request(`${ORIGIN}/api/opoint/workforce/my-assignments?companyId=company-1`, {
    headers: { cookie: `${ACCESS_COOKIE}=access-valid; ${REFRESH_COOKIE}=refresh-valid` },
  }), env);

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].id, "assignment-1");
  assert.equal(body.data.length, 1);
  assert.ok(calls.some(call => call.service === "opoint" && call.url === "/v1/me/work-assignments"));
  assert.equal(calls.some(call => call.service === "opoint" && call.url === "/v1/workforce/my-assignments"), false);
});

test("Opoint BFF cancels oversized upstream responses before buffering them", async () => {
  let pulls = 0;
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      pulls += 1;
      controller.enqueue(new Uint8Array(pulls < 3 ? 1024 * 1024 : 1));
    },
    cancel() {
      cancelled = true;
    },
  }, { highWaterMark: 0 });
  const upstream = new Response(body, {
    status: 200,
    headers: { "content-type": "application/json" },
  });
  const { env } = createEnvironment({ opointProductsResponse: upstream });
  const response = await worker.fetch(new Request(`${ORIGIN}/api/opoint/products?companyId=company-1`, {
    headers: { cookie: `${ACCESS_COOKIE}=access-valid; ${REFRESH_COOKIE}=refresh-valid` },
  }), env);

  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "company_response_too_large_or_invalid",
  });
  assert.equal(cancelled, true);
  assert.ok(pulls <= 3, "BFF must stop reading as soon as the response byte limit is exceeded");
});

test("unauthenticated business requests are rejected before reaching Opoint", async () => {
  const { env, calls } = createEnvironment();
  const response = await worker.fetch(new Request(`${ORIGIN}/api/opoint/products?companyId=company-1`), env);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "authentication_required");
  assert.equal(calls.some(call => call.service === "opoint" && call.url === "/v1/products"), false);
});

test("static assets remain available through the Worker assets binding", async () => {
  const { env } = createEnvironment();
  const response = await worker.fetch(new Request(`${ORIGIN}/`), env);
  assert.equal(await response.text(), "static:/");
});

test("temporary OID verification failures preserve cookies and do not attempt refresh", async () => {
  for (const verifyStatus of [408, 425, 429, 500, 503]) {
    const { env, calls } = createEnvironment({ verifyStatus });
    const response = await worker.fetch(
      sessionRequest(`${ACCESS_COOKIE}=access-valid; ${REFRESH_COOKIE}=refresh-valid`), env,
    );
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(calls.some(call => call.url === "/auth/refresh"), false);
    assert.equal(calls.some(call => call.service === "opoint"), false);
  }
});

test("unexpected refresh errors preserve cookies rather than falsely signing out", async () => {
  const { env } = createEnvironment({ refreshStatus: 404 });
  const response = await worker.fetch(
    sessionRequest(`${ACCESS_COOKIE}=access-expired; ${REFRESH_COOKIE}=refresh-valid`), env,
  );
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("set-cookie"), null);
});

test("malformed successful membership responses fail closed instead of reporting an empty workspace", async () => {
  for (const data of [{}, { memberships: [{} , null] }]) {
    const { env, calls } = createEnvironment({ membershipResponse: jsonResponse({ data }) });
    const response = await worker.fetch(
      new Request(`${ORIGIN}/api/opoint/products?companyId=company-1`, {
        headers: { cookie: `${ACCESS_COOKIE}=access-valid; ${REFRESH_COOKIE}=refresh-valid` },
      }), env,
    );
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, "company_membership_response_invalid");
    assert.equal(calls.some(call => call.url === "/v1/products"), false);
  }
});

test("an explicit empty membership list is still a valid identity session", async () => {
  const { env } = createEnvironment({ membershipResponse: jsonResponse({ data: { userId: "user-100", memberships: [] } }) });
  const response = await worker.fetch(
    sessionRequest(`${ACCESS_COOKIE}=access-valid`), env,
  );
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).memberships, []);
});

test("business reads fail closed for another identity, inactive memberships, and unselected companies", async () => {
  const member = { company_id: "company-1", role_key: "OWNER", status: "ACTIVE", company_status: "ACTIVE" };
  for (const [data, expected] of [
    [{ userId: "another-user", memberships: [member] }, 502],
    [{ userId: "user-100", memberships: [{ ...member, status: "REVOKED" }] }, 403],
    [{ userId: "user-100", memberships: [{ ...member, company_status: "SUSPENDED" }] }, 403],
    [{ userId: "user-100", memberships: [] }, 403],
  ]) {
    const { env, calls } = createEnvironment({ membershipResponse: jsonResponse({ data }) });
    const response = await worker.fetch(new Request(`${ORIGIN}/api/opoint/products?companyId=company-1`, {
      headers: { cookie: `${ACCESS_COOKIE}=access-valid` },
    }), env);
    assert.equal(response.status, expected);
    assert.ok(!calls.some(call => call.url === "/v1/products"));
  }
});

test("company reads require an explicit authorized company and reject duplicate or unknown parameters", async () => {
  for (const [query, status] of [["",403], ["?companyId=other",403], ["?companyId=company-1&companyId=other",400], ["?companyId=company-1&unknown=1",400]]) {
    const { env, calls } = createEnvironment();
    const response = await worker.fetch(new Request(`${ORIGIN}/api/opoint/products${query}`, {
      headers: { cookie: `${ACCESS_COOKIE}=access-valid` },
    }), env);
    assert.equal(response.status, status);
    assert.ok(!calls.some(call => call.url === "/v1/products"));
  }
});

test("staff directory is denied before proxying for a non-management member", async () => {
  const { env, calls } = createEnvironment({ membershipResponse: jsonResponse({ data: {
    userId: "user-100",
    memberships: [{ company_id: "company-1", role_key: "CASHIER", status: "ACTIVE", company_status: "ACTIVE" }],
  } }) });
  const response = await worker.fetch(new Request(`${ORIGIN}/api/opoint/staff?companyId=company-1`, {
    headers: { cookie: `${ACCESS_COOKIE}=access-valid` },
  }), env);
  assert.equal(response.status, 403);
  assert.ok(!calls.some(call => call.url === "/v1/staff"));
});

test("OTP proxy exposes only allowlisted MFA codes, not upstream detail", async () => {
  for (const code of ["TWO_FACTOR_REQUIRED", "TWO_FACTOR_INVALID", "INTERNAL"]) {
    const { env } = createEnvironment({otpFailure:{code,error:"upstream diagnostic"}});
    const response = await worker.fetch(post("/api/auth/otp/verify", {email:"staff@example.test",code:"A1234"}), env);
    assert.equal(response.status,403);
    const body = await response.json();
    assert.equal(body.code, code === "INTERNAL" ? undefined : code);
    assert.ok(!JSON.stringify(body).includes("upstream diagnostic"));
    assert.equal(response.headers.get("set-cookie"),null);
  }
});
