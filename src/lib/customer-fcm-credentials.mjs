import { OTYA_CLIENT_FIREBASE_PROJECT, OTYA_CLIENT_ANDROID_PACKAGE } from "./otya-cloud-identity.mjs";

// Otya Client uses distinct environment-specific server credentials. The
// legacy Omy/OPoint/FCM/App Distribution credentials are never fallbacks.
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const PROJECT = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
// Production identity was verified in Firebase on 28 December 2026.
// Staging has not yet been verified. Never infer it from a project ID or
// credential supplied by a device, request, or retired product.
export const CUSTOMER_FCM_PRODUCTION_PROJECT = OTYA_CLIENT_FIREBASE_PROJECT;
export const CUSTOMER_FCM_PACKAGE = OTYA_CLIENT_ANDROID_PACKAGE;
export function isCustomerFcmProject(projectId, environment, verifiedStagingProjectId) {
  if (typeof projectId !== "string" || !PROJECT.test(projectId)) return false;
  if (environment === "production") return projectId === CUSTOMER_FCM_PRODUCTION_PROJECT;
  return environment === "staging" &&
    typeof verifiedStagingProjectId === "string" &&
    projectId === verifiedStagingProjectId &&
    projectId.startsWith("otya-client-") &&
    projectId !== CUSTOMER_FCM_PRODUCTION_PROJECT;
}

export const CUSTOMER_FCM_CREDENTIAL_NAMES = Object.freeze({
  staging: "OTYA_CLIENT_FCM_STAGING_SERVICE_ACCOUNT_JSON",
  production: "OTYA_CLIENT_FCM_PRODUCTION_SERVICE_ACCOUNT_JSON",
});

export function createCustomerFcmAccessTokenPort({ env, environment, projectId, verifiedStagingProjectId, exchangeGoogleToken } = {}) {
  return async function getAccessToken(request = {}) {
    const name = Object.hasOwn(CUSTOMER_FCM_CREDENTIAL_NAMES, environment)
      ? CUSTOMER_FCM_CREDENTIAL_NAMES[environment] : null;
    if (!name || !isCustomerFcmProject(projectId, environment, verifiedStagingProjectId) || request.environment !== environment ||
        request.projectId !== projectId || typeof exchangeGoogleToken !== "function") {
      throw new Error("Otya Client FCM configuration required");
    }
    try {
      const binding = env?.[name];
      const raw = typeof binding === "string" ? binding
        : typeof binding?.get === "function" ? await binding.get() : null;
      if (typeof raw !== "string" || raw.length > 65536) throw new Error();
      const account = JSON.parse(raw);
      if (account?.type !== "service_account" || account.project_id !== projectId ||
          typeof account.client_email !== "string" ||
          !account.client_email.endsWith("@" + projectId + ".iam.gserviceaccount.com") ||
          typeof account.private_key !== "string" || !account.private_key.startsWith("-----BEGIN PRIVATE KEY-----") ||
          (account.token_uri != null && account.token_uri !== "https://oauth2.googleapis.com/token")) {
        throw new Error();
      }
      return await exchangeGoogleToken(raw, [SCOPE]);
    } catch {
      // No provider response, secret details or key material in errors.
      throw new Error("Otya Client FCM credential unavailable");
    }
  };
}
