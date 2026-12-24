// Firebase is a replaceable customer inbox hint transport, never an inbox,
// identity provider or financial record. Only a trusted server-side dispatcher
// may supply an installation resolved from an authorized Otya device record.
const PROJECT = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const PACKAGE = /^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*){1,8}$/;
const TOKEN = /^[a-zA-Z0-9:_.-]{20,4096}$/;

export function createCustomerFcmTransport({ enabled = false, projectId, packageName, environment, getAccessToken, fetchImpl = fetch } = {}) {
  const configured = enabled === true &&
    typeof projectId === "string" && PROJECT.test(projectId) &&
    typeof packageName === "string" && PACKAGE.test(packageName) &&
    ["staging", "production"].includes(environment) &&
    typeof getAccessToken === "function" && typeof fetchImpl === "function";

  return async function sendInboxHint(device) {
    if (enabled !== true) return { status: "disabled" };
    if (!configured) return { status: "configuration_required" };
    if (!device || device.product !== "otya-client" || device.environment !== environment ||
      device.projectId !== projectId || device.packageName !== packageName ||
      device.active !== true || device.pushAllowed !== true ||
      typeof device.token !== "string" || !TOKEN.test(device.token)) {
      return { status: "skipped" };
    }
    // Access token port must resolve the dedicated environment's credential
    // and enforce the project binding. Never use a legacy media credential.
    let accessToken;
    try {
      accessToken = await getAccessToken({ projectId, environment });
    } catch {
      return { status: "configuration_required" };
    }
    if (typeof accessToken !== "string" || !/^[\x21-\x7e]{16,8192}$/.test(accessToken)) {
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
      response = await fetchImpl("https://fcm.googleapis.com/v1/projects/" + projectId + "/messages:send", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: { authorization: "Bearer " + accessToken, "content-type": "application/json" },
        body: JSON.stringify({ message }),
      });
    } catch {
      // Delivery may be uncertain. Queue policy decides whether/when to retry.
      return { status: "unknown" };
    }
    if (response.ok) return { status: "accepted" }; // not handset delivery
    if (response.status === 429 || response.status >= 500) return { status: "retry_later" };
    if (response.status === 401 || response.status === 403) return { status: "configuration_required" };
    if (response.status === 404) {
      // A generic 404 may mean a wrong project; revoke only a confirmed FCM
      // UNREGISTERED installation token. Do not log raw provider responses.
      try {
        const body = await response.json();
        if (body?.error?.details?.some?.(detail => detail?.["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError" && detail?.errorCode === "UNREGISTERED")) {
          return { status: "unregistered" };
        }
      } catch { /* malformed or non-FCM response */ }
      return { status: "configuration_required" };
    }
    return { status: "rejected" };
  };
}
