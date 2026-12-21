import { McpBodyTooLargeError, readBoundedUtf8, validRpcRequest, validClientMeta, correlationId } from "./mcp/transport.mjs";
import { INTERNAL_GITHUB_REPOSITORIES, internalMcpArguments } from "./mcp/internal-operations-policy.mjs";

function response(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(String(left || ""));
  const b = new TextEncoder().encode(String(right || ""));
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

function safeLimit(value, fallback = 20) {
  const parsed = Number.parseInt(String(value || ""), 10);
  return Number.isFinite(parsed) ? Math.max(1, Math.min(50, parsed)) : fallback;
}

function safeWindow(value, fallback = "-24 hours") {
  const allowed = new Set(["-1 hour", "-24 hours", "-7 days", "-14 days"]);
  return allowed.has(String(value || "")) ? String(value) : fallback;
}

function redactAiText(value, max = 900) {
  return String(value || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "<email>")
    .replace(/\+?[0-9][0-9 ()-]{7,}[0-9]/g, "<phone>")
    .replace(/\b(?:bearer|token|authorization|api[_ -]?key)\s*[:=]?\s*[A-Za-z0-9._~-]{10,}/gi, "<secret>")
    .replace(/(?:\/data\/user\/\d+\/\S+|\/data\/data\/\S+)/gi, "<app-data>")
    .replace(/\/storage\/emulated\/\d+(?:\/\S*)?/gi, "<device-storage>")
    .replace(/[A-Z]:\\Users\\\S+/gi, "<user-path>")
    .replace(/\/home\/\S+/gi, "<user-path>")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

async function first(db, sql, ...params) {
  let statement = db.prepare(sql);
  if (params.length) statement = statement.bind(...params);
  return statement.first();
}

async function all(db, sql, ...params) {
  let statement = db.prepare(sql);
  if (params.length) statement = statement.bind(...params);
  const result = await statement.all();
  return result.results || [];
}

async function optionalMetric(db, sql, ...params) {
  try {
    const row = await first(db, sql, ...params);
    const value = row ? Object.values(row)[0] : null;
    return value == null ? 0 : Number(value);
  } catch {
    return null;
  }
}

async function readCrashGroups(db, window, limit) {
  return all(db, `
    WITH recent AS (
      SELECT id,group_id,error_type,device_id,app_version,version_code,description,stack_trace,created_at
      FROM crash_reports
      WHERE created_at >= datetime('now', ?1)
    ), grouped AS (
      SELECT group_id,error_type,COUNT(*) AS count,
        COUNT(DISTINCT NULLIF(device_id,'')) AS devices,
        MAX(created_at) AS latest
      FROM recent
      GROUP BY group_id,error_type
      ORDER BY count DESC
      LIMIT ?2
    )
    SELECT grouped.*,
      (SELECT id FROM recent r
        WHERE COALESCE(r.group_id,'')=COALESCE(grouped.group_id,'')
          AND COALESCE(r.error_type,'')=COALESCE(grouped.error_type,'')
        ORDER BY r.created_at DESC LIMIT 1) AS sample_id,
      (SELECT app_version FROM recent r
        WHERE COALESCE(r.group_id,'')=COALESCE(grouped.group_id,'')
          AND COALESCE(r.error_type,'')=COALESCE(grouped.error_type,'')
        ORDER BY r.created_at DESC LIMIT 1) AS app_version,
      (SELECT version_code FROM recent r
        WHERE COALESCE(r.group_id,'')=COALESCE(grouped.group_id,'')
          AND COALESCE(r.error_type,'')=COALESCE(grouped.error_type,'')
        ORDER BY r.created_at DESC LIMIT 1) AS version_code,
      (SELECT description FROM recent r
        WHERE COALESCE(r.group_id,'')=COALESCE(grouped.group_id,'')
          AND COALESCE(r.error_type,'')=COALESCE(grouped.error_type,'')
        ORDER BY r.created_at DESC LIMIT 1) AS sample_description,
      (SELECT stack_trace FROM recent r
        WHERE COALESCE(r.group_id,'')=COALESCE(grouped.group_id,'')
          AND COALESCE(r.error_type,'')=COALESCE(grouped.error_type,'')
        ORDER BY r.created_at DESC LIMIT 1) AS sample_stack
    FROM grouped
    ORDER BY count DESC
  `, window, limit);
}

async function resolveSecretStoreValue(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value.get !== "function") return "";
  try {
    const secret = await value.get();
    return typeof secret === "string" ? secret : "";
  } catch {
    return "";
  }
}

const INTERNAL_MCP_PROTOCOL_VERSION = "2026-07-28";
const INTERNAL_MCP_BODY_LIMIT = 32 * 1024;
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_TIMEOUT_MS = 8000;
const FIREBASE_REMOTE_CONFIG_SCOPE = "https://www.googleapis.com/auth/firebase.remoteconfig";
const GCP_READONLY_SCOPE = "https://www.googleapis.com/auth/cloudplatformprojects.readonly";

const INTERNAL_MCP_TOOLS = [
  {
    name: "otya_firebase_remote_config_summary",
    title: "Firebase Remote Config summary",
    description: "Read-only summary for the Firebase Remote Config project currently pinned in OEnd/OID configuration (otya-player). Omy Play's current product setup separately names omyplay-otya-prod; this tool does not resolve that project-ownership question. Returns project identity, template version, update time, and parameter names only. Never returns parameter values, service-account data, FCM tokens, or user records.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "otya_google_cloud_project_summary",
    title: "Google Cloud project summary",
    description: "Read-only metadata for the single configured Otya Google Cloud project. Requires a dedicated read-only service account. It cannot list resources, inspect IAM policies, create credentials, enable APIs, or modify infrastructure.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "otya_cloudflare_workers_summary",
    title: "Cloudflare Workers inventory",
    description: "Read-only inventory of Worker names and basic deployment/observability metadata for the single configured Otya Cloudflare account. Requires a dedicated metadata-read token. It cannot read Worker source, secrets, settings, logs, routes, or change deployments.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "otya_github_repository_summary",
    title: "GitHub repository and CI summary",
    description: "Read-only summary for one approved Otya repository, including repository metadata and the five latest workflow-run statuses. Repository selection is restricted to a fixed allowlist; tokens, workflow logs, artifacts, source files, and write operations are not exposed.",
    inputSchema: {
      type: "object",
      properties: { repository: { type: "string", enum: INTERNAL_GITHUB_REPOSITORIES } },
      required: ["repository"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "otya_egosms_readiness",
    title: "EgoSMS readiness",
    description: "Read-only SMS provider and wallet readiness categories. Does not send SMS, expose exact balances, credentials, recipients or messages, or establish callback delivery.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

async function egoSmsReadiness(env) {
  const base = { provider: "egosms", readOnly: true, callbackDeliveryVerified: false };
  const token = await resolveSecretStoreValue(env.EGOSMS_READINESS_SERVICE_TOKEN);
  if (!/^[a-f0-9]{64}$/.test(token) || typeof env.AUTH?.fetch !== "function") return { ...base, status: "setup_required" };
  try {
    const upstream = await env.AUTH.fetch(new Request("https://oid/internal/communications/egosms-readiness", {
      headers: { "x-otya-readiness-token": token, Accept: "application/json" },
      signal: AbortSignal.timeout(11000),
      redirect: "error",
    }));
    if (!upstream.ok) return { ...base, status: "unavailable" };
    const data = await readBoundedJson(upstream, 4096);
    if (data.status === "disabled") return { ...base, status: "disabled" };
    if (data.status !== "checked" || !["available", "rejected", "unavailable"].includes(data.provider)
      || !["funded", "low", "empty", "unknown"].includes(data.wallet)
      || !["valid", "invalid"].includes(data.callbackFormat) || typeof data.sendingEnabled !== "boolean") return { ...base, status: "unavailable" };
    return { ...base, status: data.provider, wallet: data.wallet, callbackFormat: data.callbackFormat, sendingEnabled: data.sendingEnabled };
  } catch { return { ...base, status: "unavailable" }; }
}

function internalMcpJson(body, status = 200) {
  return response(body, status);
}

function internalMcpError(id, code, message, status = 200, data) {
  return internalMcpJson({
    jsonrpc: "2.0",
    id: id === undefined ? null : id,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  }, status);
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function utf8Bytes(value) {
  return new TextEncoder().encode(value);
}

function parseServiceAccount(raw, expectedProjectId) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let account;
  try { account = JSON.parse(raw); } catch { return null; }
  if (!account || typeof account !== "object" || Array.isArray(account)) return null;
  const projectId = typeof account.project_id === "string" ? account.project_id.trim() : "";
  const clientEmail = typeof account.client_email === "string" ? account.client_email.trim() : "";
  const privateKey = typeof account.private_key === "string" ? account.private_key : "";
  const tokenUri = typeof account.token_uri === "string" && account.token_uri.trim()
    ? account.token_uri.trim()
    : GOOGLE_TOKEN_ENDPOINT;
  if (!projectId || projectId !== expectedProjectId || !clientEmail || !privateKey) return null;
  let parsed;
  try { parsed = new URL(tokenUri); } catch { return null; }
  if (
    parsed.protocol !== "https:"
    || parsed.origin !== "https://oauth2.googleapis.com"
    || parsed.pathname !== "/token"
    || parsed.username
    || parsed.password
    || parsed.search
    || parsed.hash
  ) return null;
  return { projectId, clientEmail, privateKey, tokenUri: parsed.toString() };
}

async function googleAccessToken(serviceAccount, scope) {
  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url(utf8Bytes(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const payload = toBase64Url(utf8Bytes(JSON.stringify({
    iss: serviceAccount.clientEmail,
    aud: serviceAccount.tokenUri,
    scope,
    iat: now,
    exp: now + 3600,
  })));
  const signingInput = header + "." + payload;
  const pemBody = serviceAccount.privateKey
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s+/g, "");
  if (!pemBody || !/^[A-Za-z0-9+/]+={0,2}$/.test(pemBody)) {
    throw new Error("service_account_key_invalid");
  }
  const derBytes = Uint8Array.from(atob(pemBody), character => character.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    derBytes.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    utf8Bytes(signingInput),
  );
  const assertion = signingInput + "." + toBase64Url(new Uint8Array(signature));
  const tokenResponse = await fetch(serviceAccount.tokenUri, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });
  if (!tokenResponse.ok) {
    try { await tokenResponse.body?.cancel(); } catch {}
    throw new Error("google_oauth_http_" + tokenResponse.status);
  }
  const tokenBody = await readBoundedJson(tokenResponse, 16 * 1024);
  if (typeof tokenBody?.access_token !== "string" || !/^[!-~]{1,8192}$/.test(tokenBody.access_token)) {
    throw new Error("google_oauth_missing_access_token");
  }
  return tokenBody.access_token;
}

async function readBoundedJson(upstream, maxBytes = 512 * 1024) {
  const length = Number(upstream.headers.get("content-length") || 0);
  if (Number.isFinite(length) && length > maxBytes) throw new Error("provider_response_too_large");
  if (!upstream.body) return {};
  const reader = upstream.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("provider_response_too_large");
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

async function firebaseRemoteConfigSummary(env) {
  const projectId = typeof env.FIREBASE_PROJECT_ID === "string" ? env.FIREBASE_PROJECT_ID.trim() : "";
  const account = parseServiceAccount(await resolveSecretStoreValue(env.FIREBASE_REMOTE_CONFIG_SERVICE_ACCOUNT_JSON), projectId);
  if (!projectId || !account) {
    return {
      provider: "firebase-remote-config",
      configured: false,
      status: "setup_required",
      projectId: projectId || null,
      detail: "The dedicated Firebase Remote Config reader secret is unavailable or does not match the configured Firebase project.",
    };
  }

  try {
    const accessToken = await googleAccessToken(account, FIREBASE_REMOTE_CONFIG_SCOPE);
    const upstream = await fetch(
      "https://firebaseremoteconfig.googleapis.com/v1/projects/" + encodeURIComponent(projectId) + "/remoteConfig",
      {
        redirect: "error",
        headers: { Authorization: "Bearer " + accessToken, Accept: "application/json", "Accept-Encoding": "gzip" },
        signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
      },
    );
    if (!upstream.ok) {
      try { await upstream.body?.cancel(); } catch {}
      return {
        provider: "firebase-remote-config",
        configured: true,
        status: upstream.status === 403 ? "permission_denied" : "unavailable",
        projectId,
        httpStatus: upstream.status,
      };
    }
    const template = await readBoundedJson(upstream);
    const parameters = template?.parameters && typeof template.parameters === "object"
      && !Array.isArray(template.parameters) ? template.parameters : {};
    const conditions = Array.isArray(template?.conditions) ? template.conditions : [];
    const groups = template?.parameterGroups && typeof template.parameterGroups === "object"
      && !Array.isArray(template.parameterGroups) ? template.parameterGroups : {};
    return {
      provider: "firebase-remote-config",
      configured: true,
      status: "connected",
      projectId,
      versionNumber: template?.version?.versionNumber ?? null,
      updateTime: template?.version?.updateTime ?? null,
      parameterCount: Object.keys(parameters).length,
      parameterNames: Object.keys(parameters).slice(0, 100),
      conditionCount: conditions.length,
      parameterGroupCount: Object.keys(groups).length,
      etagPresent: Boolean(upstream.headers.get("etag")),
      valuesWithheld: true,
    };
  } catch (error) {
    return {
      provider: "firebase-remote-config",
      configured: true,
      status: "unavailable",
      projectId,
      errorCode: redactAiText(error?.message || "firebase_unavailable", 100),
    };
  }
}

async function googleCloudProjectSummary(env) {
  const projectId = typeof env.GCP_PROJECT_ID === "string" ? env.GCP_PROJECT_ID.trim() : "";
  const expectedNumber = typeof env.GCP_PROJECT_NUMBER === "string" ? env.GCP_PROJECT_NUMBER.trim() : "";
  const account = parseServiceAccount(await resolveSecretStoreValue(env.GCP_OPERATIONS_SERVICE_ACCOUNT_JSON), projectId);
  if (!projectId || !account) {
    return {
      provider: "google-cloud-resource-manager",
      configured: false,
      status: "setup_required",
      projectId: projectId || null,
      detail: "A separate GCP_OPERATIONS_SERVICE_ACCOUNT_JSON secret for the configured project is required.",
    };
  }

  // Reject malformed configuration before making a credential exchange.
  if (!/^[1-9][0-9]{0,19}$/.test(expectedNumber)) {
    return {
      provider: "google-cloud-resource-manager",
      configured: false,
      status: "setup_required",
      projectId,
      detail: "A valid Google Cloud project number is required for Resource Manager v3.",
    };
  }
  try {
    const accessToken = await googleAccessToken(account, GCP_READONLY_SCOPE);
    const upstream = await fetch(
      "https://cloudresourcemanager.googleapis.com/v3/projects/" + encodeURIComponent(expectedNumber),
      {
        redirect: "error",
        headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" },
        signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
      },
    );
    if (!upstream.ok) {
      try { await upstream.body?.cancel(); } catch {}
      return {
        provider: "google-cloud-resource-manager",
        configured: true,
        status: upstream.status === 403 ? "permission_denied" : "unavailable",
        projectId,
        httpStatus: upstream.status,
      };
    }
    const project = await readBoundedJson(upstream, 64 * 1024);
    // Resource Manager v3 requires an exact resource name and project ID.
    const projectNumber = typeof project?.name === "string" && project.name.startsWith("projects/")
      ? project.name.slice("projects/".length)
      : "";
    const returnedProjectId = typeof project?.projectId === "string" ? project.projectId : "";
    if (projectNumber !== expectedNumber || returnedProjectId !== projectId
      || (project?.projectNumber !== undefined && project.projectNumber !== expectedNumber)) {
      return {
        provider: "google-cloud-resource-manager",
        configured: true,
        status: "project_identity_mismatch",
        projectId,
      };
    }
    return {
      provider: "google-cloud-resource-manager",
      configured: true,
      status: "connected",
      projectId: returnedProjectId,
      projectNumber,
      displayName: typeof project?.displayName === "string" ? project.displayName.slice(0, 120) : null,
      lifecycleState: typeof project?.state === "string" ? project.state : null,
      createTime: typeof project?.createTime === "string" ? project.createTime : null,
      permissions: ["resourcemanager.projects.get"],
      readOnly: true,
    };
  } catch (error) {
    return {
      provider: "google-cloud-resource-manager",
      configured: true,
      status: "unavailable",
      projectId,
      errorCode: redactAiText(error?.message || "gcp_unavailable", 100),
    };
  }
}


const CLOUDFLARE_API_ROOT = "https://api.cloudflare.com/client/v4";
const GITHUB_API_ROOT = "https://api.github.com";
const PROVIDER_TIMEOUT_MS = 8000;

async function cloudflareWorkersSummary(env) {
  const accountId = typeof env.CLOUDFLARE_ACCOUNT_ID === "string" ? env.CLOUDFLARE_ACCOUNT_ID.trim() : "";
  const token = await resolveSecretStoreValue(env.CLOUDFLARE_READONLY_API_TOKEN);
  if (!/^[a-f0-9]{32}$/i.test(accountId) || token.length < 20) {
    return {
      provider: "cloudflare-workers",
      configured: false,
      status: "setup_required",
      detail: "A Cloudflare account ID and a dedicated CLOUDFLARE_READONLY_API_TOKEN with Workers Metadata Read-Only permission are required.",
    };
  }

  try {
    const url = new URL(CLOUDFLARE_API_ROOT + "/accounts/" + encodeURIComponent(accountId) + "/workers/workers");
    url.searchParams.set("page", "1");
    url.searchParams.set("per_page", "50");
    url.searchParams.set("order_by", "name");
    url.searchParams.set("order", "asc");
    const upstream = await fetch(url.toString(), {
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!upstream.ok) {
      try { await upstream.body?.cancel(); } catch {}
      return {
        provider: "cloudflare-workers",
        configured: true,
        status: upstream.status === 401 || upstream.status === 403 ? "permission_denied" : "unavailable",
        httpStatus: upstream.status,
      };
    }
    const payload = await readBoundedJson(upstream, 256 * 1024);
    if (payload?.success !== true || !Array.isArray(payload.result)) {
      return { provider: "cloudflare-workers", configured: true, status: "unavailable" };
    }
    const workers = payload.result.slice(0, 50).map(worker => ({
      name: redactAiText(worker?.name, 80),
      createdOn: typeof worker?.created_on === "string" ? worker.created_on.slice(0, 40) : null,
      deployedOn: typeof worker?.deployed_on === "string" ? worker.deployed_on.slice(0, 40) : null,
      updatedOn: typeof worker?.updated_on === "string" ? worker.updated_on.slice(0, 40) : null,
      observabilityEnabled: worker?.observability?.enabled === true,
      logpushEnabled: worker?.logpush === true,
    })).filter(worker => /^[a-z0-9_][a-z0-9-_]{0,79}$/i.test(worker.name));
    const info = payload.result_info && typeof payload.result_info === "object" ? payload.result_info : {};
    return {
      provider: "cloudflare-workers",
      configured: true,
      status: "connected",
      accountId,
      page: Number.isInteger(info.page) ? info.page : 1,
      pageSize: workers.length,
      totalCount: Number.isFinite(info.total_count) ? info.total_count : workers.length,
      totalPages: Number.isFinite(info.total_pages) ? info.total_pages : 1,
      truncated: Number.isFinite(info.total_pages) ? info.total_pages > 1 : false,
      workers,
      source: "account-worker-inventory",
    };
  } catch (error) {
    return {
      provider: "cloudflare-workers",
      configured: true,
      status: "unavailable",
      errorCode: redactAiText(error?.message || "cloudflare_unavailable", 100),
    };
  }
}

async function githubRepositorySummary(env, args) {
  const repository = typeof args?.repository === "string" ? args.repository : "";
  if (!INTERNAL_GITHUB_REPOSITORIES.includes(repository)) {
    return { provider: "github", configured: false, status: "invalid_repository" };
  }
  const token = await resolveSecretStoreValue(env.GITHUB_READONLY_TOKEN);
  if (token.length < 20) {
    return {
      provider: "github",
      configured: false,
      status: "setup_required",
      repository,
      detail: "A separate GITHUB_READONLY_TOKEN restricted to the approved repositories with Metadata Read and Actions Read permissions is required.",
    };
  }

  const headers = {
    Authorization: "Bearer " + token,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Otya-Internal-Operations-MCP",
  };
  const encoded = repository.split("/").map(encodeURIComponent).join("/");
  try {
    const [repositoryResponse, runsResponse] = await Promise.all([
      fetch(GITHUB_API_ROOT + "/repos/" + encoded, {
        headers, redirect: "manual", signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      }),
      fetch(GITHUB_API_ROOT + "/repos/" + encoded + "/actions/runs?per_page=5", {
        headers, redirect: "manual", signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      }),
    ]);
    if (!repositoryResponse.ok) {
      try { await repositoryResponse.body?.cancel(); } catch {}
      try { await runsResponse.body?.cancel(); } catch {}
      return {
        provider: "github",
        configured: true,
        status: repositoryResponse.status === 401 || repositoryResponse.status === 403 ? "permission_denied" : "repository_unavailable",
        repository,
        httpStatus: repositoryResponse.status,
      };
    }
    const repo = await readBoundedJson(repositoryResponse, 64 * 1024);
    if (typeof repo?.full_name !== "string" || repo.full_name.toLowerCase() !== repository.toLowerCase()) {
      try { await runsResponse.body?.cancel(); } catch {}
      return { provider: "github", configured: true, status: "repository_identity_mismatch", repository };
    }
    const base = {
      provider: "github",
      configured: true,
      status: "connected",
      repository,
      visibility: typeof repo.visibility === "string" ? repo.visibility : (repo.private === true ? "private" : "public"),
      defaultBranch: typeof repo.default_branch === "string" ? redactAiText(repo.default_branch, 80) : null,
      archived: repo.archived === true,
      updatedAt: typeof repo.updated_at === "string" ? repo.updated_at.slice(0, 40) : null,
      pushedAt: typeof repo.pushed_at === "string" ? repo.pushed_at.slice(0, 40) : null,
    };
    if (!runsResponse.ok) {
      try { await runsResponse.body?.cancel(); } catch {}
      return { ...base, workflowStatus: "unavailable", workflowRuns: [] };
    }
    const runs = await readBoundedJson(runsResponse, 128 * 1024);
    const recent = Array.isArray(runs?.workflow_runs) ? runs.workflow_runs.slice(0, 5) : [];
    return {
      ...base,
      workflowStatus: "connected",
      workflowRunCount: Number.isFinite(runs?.total_count) ? runs.total_count : recent.length,
      latestWorkflowRuns: recent.map(run => ({
        name: redactAiText(run?.name, 100),
        event: redactAiText(run?.event, 40),
        status: redactAiText(run?.status, 40),
        conclusion: typeof run?.conclusion === "string" ? redactAiText(run.conclusion, 40) : null,
        runNumber: Number.isInteger(run?.run_number) ? run.run_number : null,
        createdAt: typeof run?.created_at === "string" ? run.created_at.slice(0, 40) : null,
        updatedAt: typeof run?.updated_at === "string" ? run.updated_at.slice(0, 40) : null,
        url: typeof run?.html_url === "string" && run.html_url.startsWith("https://github.com/") ? run.html_url.slice(0, 300) : null,
      })),
    };
  } catch (error) {
    return {
      provider: "github",
      configured: true,
      status: "unavailable",
      repository,
      errorCode: redactAiText(error?.message || "github_unavailable", 100),
    };
  }
}


async function handleInternalMcp(request, env, requestId) {
  if (env.MCP_INTERNAL_ENABLED !== "true") return response({ error: "not_found" }, 404);
  if (request.method !== "POST") return response({ error: "method_not_allowed" }, 405);
  const contentType = request.headers.get("content-type") || "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) return response({ error: "unsupported_media_type" }, 415);
  const accept = request.headers.get("accept") || "";
  const accepted = accept.split(",").map(value => value.trim().split(";")[0].toLowerCase());
  if (!accepted.includes("application/json") || !accepted.includes("text/event-stream")) {
    return response({ error: "accept_header_must_allow_json_and_event_stream" }, 406);
  }

  let bodyText = "";
  try { bodyText = await readBoundedUtf8(request, INTERNAL_MCP_BODY_LIMIT); } catch (error) {
    if (error instanceof McpBodyTooLargeError) return response({ error: "request_body_too_large" }, 413);
    return internalMcpError(null, -32700, "Parse error", 400);
  }

  let body;
  try { body = JSON.parse(bodyText); } catch {
    return internalMcpError(null, -32700, "Parse error", 400);
  }
  if (!validRpcRequest(body)) {
    return internalMcpError(null, -32600, "Invalid Request", 400);
  }

  if (!validClientMeta(body.params)
    || body.params._meta["io.modelcontextprotocol/protocolVersion"] !== INTERNAL_MCP_PROTOCOL_VERSION
    || request.headers.get("mcp-protocol-version") !== INTERNAL_MCP_PROTOCOL_VERSION) {
    return internalMcpError(body.id, -32020, "MCP request metadata or protocol header is invalid", 400);
  }
  if (request.headers.get("mcp-method") !== body.method) {
    return internalMcpError(body.id, -32020, "Mcp-Method header does not match the JSON-RPC method", 400);
  }
  if (body.method === "tools/call") {
    const toolName = body.params?.name;
    if (typeof toolName !== "string" || request.headers.get("mcp-name") !== toolName) {
      return internalMcpError(body.id, -32020, "Mcp-Name header does not match params.name", 400);
    }
  }

  if (body.method === "server/discover") {
    return internalMcpJson({
      jsonrpc: "2.0",
      id: body.id,
      result: {
        resultType: "complete",
        supportedVersions: [INTERNAL_MCP_PROTOCOL_VERSION],
        capabilities: { tools: {} },
        _meta: { "io.modelcontextprotocol/serverInfo": {
          name: "otya-internal-operations-mcp",
          version: "0.1.0",
          description: "Private read-only Otya infrastructure integrations",
        } },
        instructions: "Private Otya internal interface. Only five fixed read-only tools are exposed: Firebase Remote Config metadata, one Google Cloud project summary, Cloudflare Worker inventory metadata, allowlisted GitHub repository/Actions summaries, and EgoSMS readiness categories. No IAM, secrets, source code, logs, artifacts, deployments, writes, or arbitrary API requests are exposed.",
        ttlMs: 15000,
        cacheScope: "private",
      },
    });
  }

  if (body.method === "tools/list") {
    return internalMcpJson({
      jsonrpc: "2.0",
      id: body.id,
      result: {
        resultType: "complete",
        tools: INTERNAL_MCP_TOOLS,
        ttlMs: 15000,
        cacheScope: "private",
      },
    });
  }

  if (body.method !== "tools/call") {
    return internalMcpError(body.id, -32601, "Method not found", 404);
  }

  const name = body.params?.name;
  const args = body.params.arguments === undefined ? {} : body.params.arguments;
  if (!INTERNAL_MCP_TOOLS.some(tool => tool.name === name)) {
    return internalMcpError(body.id, -32602, "Unknown internal tool");
  }
  const safeArgs = internalMcpArguments(name, args);
  if (!safeArgs) {
    return internalMcpJson({
      jsonrpc: "2.0",
      id: body.id,
      result: {
        resultType: "complete",
        content: [{ type: "text", text: "The supplied arguments are not allowed for this tool." }],
        isError: true,
      },
    });
  }

  const data = name === "otya_firebase_remote_config_summary"
    ? await firebaseRemoteConfigSummary(env)
    : name === "otya_google_cloud_project_summary"
      ? await googleCloudProjectSummary(env)
      : name === "otya_cloudflare_workers_summary"
        ? await cloudflareWorkersSummary(env)
        : name === "otya_egosms_readiness"
          ? await egoSmsReadiness(env)
          : await githubRepositorySummary(env, safeArgs);

  console.log(JSON.stringify({
    event: "otya_internal_mcp_tool_call",
    requestId,
    tool: name,
    outcome: data.status,
  }));

  return internalMcpJson({
    jsonrpc: "2.0",
    id: body.id,
    result: {
      resultType: "complete",
      content: [{ type: "text", text: JSON.stringify(data) }],
      structuredContent: data,
    },
  });
}


export async function handleAiInternalRequest(request, env) {
  const expected = await resolveSecretStoreValue(env?.OTYA_AI_CORE_SERVICE_TOKEN);
  const provided = String(request.headers.get("x-otya-ai-core-token") || "");
  if (expected.length < 32 || !constantTimeEqual(expected, provided)) {
    return response({ error: "unauthorized" }, 401);
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  if (path === "/internal/ai/mcp") {
    if (!env.RATE_LIMITER || typeof env.RATE_LIMITER.limit !== "function") {
      return response({ error: "rate_limiter_unavailable" }, 503);
    }
    const limiterKey = "internal-mcp:" + (request.headers.get("cf-connecting-ip") || "service-binding");
    try {
      const limit = await env.RATE_LIMITER.limit({ key: limiterKey });
      if (!limit?.success) return response({ error: "rate_limited" }, 429);
    } catch {
      return response({ error: "rate_limiter_unavailable" }, 503);
    }
    return handleInternalMcp(request, env, correlationId(request));
  }
  if (!env?.DB) return response({ error: "core_database_unavailable" }, 503);

  if (method === "GET" && path === "/internal/ai/operations-snapshot") {
    const window = safeWindow(url.searchParams.get("window"));
    const [
      users, devices, activeDevices, downloads, crashes, feedback, feedbackPending,
      queueFailures, queueDelivery, crashGroups, feedbackItems, latestRelease,
    ] = await Promise.all([
      optionalMetric(env.DB, "SELECT COUNT(*) AS n FROM users"),
      optionalMetric(env.DB, "SELECT COUNT(*) AS n FROM devices"),
      optionalMetric(env.DB, "SELECT COUNT(*) AS n FROM devices WHERE last_seen_at >= datetime('now', ?1)", window),
      optionalMetric(env.DB, "SELECT COUNT(*) AS n FROM downloads WHERE created_at >= datetime('now', ?1)", window),
      optionalMetric(env.DB, "SELECT COUNT(*) AS n FROM crash_reports WHERE created_at >= datetime('now', ?1)", window),
      optionalMetric(env.DB, "SELECT COUNT(*) AS n FROM feedback WHERE created_at >= datetime('now', ?1)", window),
      optionalMetric(env.DB, "SELECT COUNT(*) AS n FROM feedback WHERE category IS NULL AND created_at >= datetime('now', ?1)", window),
      optionalMetric(env.DB, "SELECT COALESCE(SUM(failed_count),0) AS n FROM queue_delivery_events WHERE created_at >= datetime('now', ?1)", window),
      all(env.DB, "SELECT queue_name,outcome,COUNT(*) AS events,COALESCE(SUM(sent_count),0) AS sent,COALESCE(SUM(failed_count),0) AS failed,COALESCE(SUM(transient_failed),0) AS transient_failed,COALESCE(SUM(removed_count),0) AS removed,COALESCE(SUM(total_count),0) AS total,MAX(created_at) AS latest FROM queue_delivery_events WHERE created_at >= datetime('now', ?1) GROUP BY queue_name,outcome ORDER BY failed DESC,events DESC LIMIT 12", window),
      readCrashGroups(env.DB, window, 8),
      all(env.DB, "SELECT id,category,description,created_at FROM feedback WHERE created_at >= datetime('now', ?1) ORDER BY created_at DESC LIMIT 12", window),
      first(env.DB, "SELECT tag,version,version_code,changelog,released_at FROM releases ORDER BY released_at DESC LIMIT 1").catch(() => null),
    ]);
    return response({
      ok: true,
      generatedAt: new Date().toISOString(),
      window,
      metrics: { users, devices, activeDevices24h: activeDevices, downloads, crashes, feedback, feedbackPending, failedQueueEvents: queueFailures },
      queueDelivery,
      crashGroups: crashGroups.map(row => ({
        ...row,
        error_type: redactAiText(row.error_type, 120),
        sample_description: redactAiText(row.sample_description, 500),
        sample_stack: redactAiText(row.sample_stack, 900),
      })),
      feedbackItems: feedbackItems.map(row => ({
        id: String(row.id),
        category: row.category || null,
        description: redactAiText(row.description, 700),
        created_at: row.created_at,
      })),
      latestRelease: latestRelease || null,
    });
  }

  if (method === "GET" && path === "/internal/ai/feedback") {
    const limit = safeLimit(url.searchParams.get("limit"));
    const rows = await all(env.DB, "SELECT id,category,description,created_at FROM feedback ORDER BY created_at DESC LIMIT ?1", limit);
    return response({ ok: true, items: rows.map(row => ({
      id: String(row.id),
      category: row.category || null,
      description: redactAiText(row.description, 900),
      createdAt: row.created_at,
    })) });
  }

  if (method === "GET" && path === "/internal/ai/crashes") {
    const window = safeWindow(url.searchParams.get("window"), "-1 hour");
    const limit = safeLimit(url.searchParams.get("limit"), 8);
    const count = await optionalMetric(env.DB, "SELECT COUNT(*) AS n FROM crash_reports WHERE created_at >= datetime('now', ?1)", window);
    const groups = await readCrashGroups(env.DB, window, limit);
    return response({ ok: true, count, window, groups: groups.map(row => ({
      ...row,
      error_type: redactAiText(row.error_type, 120),
      sample_description: redactAiText(row.sample_description, 500),
      sample_stack: redactAiText(row.sample_stack, 900),
    })) });
  }

  if (method === "GET" && path === "/internal/ai/downloads/hourly") {
    const rows = await all(env.DB, "SELECT strftime('%Y-%m-%d %H:00', created_at) AS hour,COUNT(*) AS count FROM downloads WHERE created_at >= datetime('now','-24 hours') GROUP BY hour ORDER BY hour");
    return response({ ok: true, items: rows.map(row => ({ hour: row.hour, count: Number(row.count || 0) })) });
  }

  if (method === "GET" && path === "/internal/ai/users/churn-candidates") {
    const limit = safeLimit(url.searchParams.get("limit"), 50);
    const rows = await all(env.DB, "SELECT user_id,MAX(last_seen_at) AS last_seen_at FROM devices WHERE user_id IS NOT NULL GROUP BY user_id HAVING MAX(last_seen_at) >= datetime('now','-14 days') AND MAX(last_seen_at) < datetime('now','-7 days') ORDER BY last_seen_at ASC LIMIT ?1", limit);
    return response({ ok: true, users: rows.map(row => ({ user_id: String(row.user_id), last_seen_at: row.last_seen_at })) });
  }

  if (method === "GET" && path === "/internal/ai/releases") {
    const limit = safeLimit(url.searchParams.get("limit"), 8);
    const rows = await all(env.DB, "SELECT tag,version,version_code,changelog,released_at FROM releases ORDER BY released_at DESC LIMIT ?1", limit);
    return response({ ok: true, releases: rows.map(row => ({
      tag: row.tag, version: row.version, versionCode: row.version_code,
      changelog: redactAiText(row.changelog, 1800), releasedAt: row.released_at,
    })) });
  }

  if (method === "POST" && path === "/internal/ai/feedback/classify") {
    let body;
    try { body = await request.json(); } catch { return response({ error: "invalid_json" }, 400); }
    const id = String(body.feedbackId || "").trim().slice(0, 100);
    const categories = new Set(["bug","feature_request","support","billing","performance","other","complaint","praise","crash_report"]);
    const category = String(body.category || "").trim().toLowerCase();
    if (!id || !categories.has(category)) return response({ error: "invalid_classification" }, 400);
    try {
      const result = await env.DB.prepare("UPDATE feedback SET category = ?1 WHERE id = ?2").bind(category, id).run();
      return response({ ok: true, updated: Number(result.meta?.changes || 0) });
    } catch {
      return response({ error: "feedback_update_failed" }, 503);
    }
  }

  if (method === "POST" && path === "/internal/ai/crashes/group") {
    let body;
    try { body = await request.json(); } catch { return response({ error: "invalid_json" }, 400); }
    const id = String(body.reportId || "").trim().slice(0, 100);
    const group = redactAiText(body.group || "", 100);
    if (!id || !group) return response({ error: "invalid_crash_triage" }, 400);
    try {
      const result = await env.DB.prepare("UPDATE crash_reports SET group_id = ?1 WHERE id = ?2").bind(group, id).run();
      return response({ ok: true, updated: Number(result.meta?.changes || 0) });
    } catch {
      return response({ error: "crash_update_failed" }, 503);
    }
  }

  if (method === "POST" && path === "/internal/ai/releases/changelog") {
    let body;
    try { body = await request.json(); } catch { return response({ error: "invalid_json" }, 400); }
    const tag = String(body.tag || "").trim().slice(0, 100);
    const changelog = redactAiText(body.changelog || "", 12000);
    if (!tag || !changelog) return response({ error: "invalid_changelog" }, 400);
    try {
      const result = await env.DB.prepare("UPDATE releases SET changelog = ?1 WHERE tag = ?2").bind(changelog, tag).run();
      return response({ ok: true, updated: Number(result.meta?.changes || 0) });
    } catch {
      return response({ error: "changelog_update_failed" }, 503);
    }
  }

  return response({ error: "not_found" }, 404);
}
