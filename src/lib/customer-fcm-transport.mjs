// Firebase is a replaceable customer inbox hint transport, never an inbox,
// identity provider or financial record. Only a trusted server-side dispatcher
// may supply an installation resolved from an authorized Otya device record.
import { CUSTOMER_FCM_PACKAGE, isCustomerFcmProject } from "./customer-fcm-credentials.mjs";
const TOKEN = /^[a-zA-Z0-9:_.-]{20,4096}$/;

const ERROR_BODY_LIMIT = 16 * 1024;

function discardBody(response) {
  try { void response?.body?.cancel().catch(() => {}); } catch { /* best effort */ }
}

async function readErrorBody(response, signal) {
  if (!response.body || Number(response.headers.get("content-length")) > ERROR_BODY_LIMIT) {
    discardBody(response);
    return null;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "", bytes = 0;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (signal.aborted) return null;
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > ERROR_BODY_LIMIT) return null;
      text += decoder.decode(value, { stream: true });
    }
    return null;
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

export function createCustomerFcmTransport({
  enabled = false, projectId, packageName, environment, verifiedStagingProjectId, getAccessToken, fetchImpl = fetch,
  timeoutMs = 8000,
} = {}) {
  const configured = enabled === true &&
    isCustomerFcmProject(projectId, environment, verifiedStagingProjectId) &&
    packageName === CUSTOMER_FCM_PACKAGE &&
    ["staging", "production"].includes(environment) &&
    typeof getAccessToken === "function" && typeof fetchImpl === "function" &&
    Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000;

  return async function sendInboxHint(device) {
    if (enabled !== true) return { status: "disabled" };
    if (!configured) return { status: "configuration_required" };
    if (!device || device.product !== "otya-client" || device.environment !== environment ||
      device.projectId !== projectId || device.packageName !== packageName ||
      device.active !== true || device.pushAllowed !== true ||
      typeof device.token !== "string" || !TOKEN.test(device.token)) {
      return { status: "skipped" };
    }
    // One total deadline covers credentials, provider headers, and the only
    // response body we ever inspect. A timed-out credential cannot initiate a
    // send later, even if its underlying token exchange eventually settles.
    const controller = new AbortController();
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("FCM deadline exceeded"));
      }, timeoutMs);
    });
    const withinDeadline = (promise) => Promise.race([promise, deadline]);
    try {
      let accessToken;
      try {
        accessToken = await withinDeadline(getAccessToken({ projectId, environment }));
      } catch {
        return { status: "configuration_required" };
      }
      if (controller.signal.aborted || typeof accessToken !== "string" ||
          !/^[A-Za-z0-9._~+\/-]{16,8192}={0,2}$/.test(accessToken) || accessToken.length > 8192) {
        return { status: "configuration_required" };
      }
      // Deliberately fixed content. No IDs, amounts, names, phone numbers, URLs,
      // arbitrary notification text or provider-sensitive transaction data.
      const message = {
        token: device.token,
        notification: { title: "Otya", body: "You have an update. Open Otya to view it." },
        data: { kind: "inbox_refresh" },
        android: {
          restricted_package_name: packageName,
          priority: "NORMAL",
          ttl: "3600s",
          collapse_key: "otya_inbox",
        },
      };
      let response;
      try {
        response = await withinDeadline(fetchImpl("https://fcm.googleapis.com/v1/projects/" + projectId + "/messages:send", {
          method: "POST",
          redirect: "error",
          signal: controller.signal,
          headers: { authorization: "Bearer " + accessToken, "content-type": "application/json" },
          body: JSON.stringify({ message }),
        }));
      } catch {
        // Delivery may be uncertain. Queue policy decides whether/when to retry.
        return { status: "unknown" };
      }
      if (response.status !== 404) discardBody(response);
      if (response.ok) return { status: "accepted" }; // not handset delivery
      if (response.status === 429 || response.status >= 500) return { status: "retry_later" };
      if (response.status === 401 || response.status === 403) return { status: "configuration_required" };
      if (response.status === 404) {
        // A generic 404 may mean a wrong project. Revoke only a confirmed,
        // bounded FCM UNREGISTERED reply; never log raw provider responses.
        try {
          const body = await withinDeadline(readErrorBody(response, controller.signal));
          if (Array.isArray(body?.error?.details) &&
              body.error.details.some(detail => detail?.["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError" && detail?.errorCode === "UNREGISTERED")) {
            return { status: "unregistered" };
          }
        } catch { /* malformed, oversized, timed-out or non-FCM response */ }
        return { status: "configuration_required" };
      }
      return { status: "rejected" };
    } finally {
      clearTimeout(timer);
    }
  };
}
