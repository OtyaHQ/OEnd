const MAX_NAME_LENGTH = 120;
const MAX_TAGLINE_LENGTH = 180;
const DEPLOYMENT_PROFILES = new Set(["otya_ecosystem"]);

function cleanText(value, fallback, maxLength, fieldName) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string") throw new TypeError(fieldName + " must be text.");
  const result = value.trim();
  if (!result || result.length > maxLength || /[\u0000-\u001f\u007f]/.test(result)) {
    throw new TypeError(fieldName + " must be non-empty text within the allowed length.");
  }
  return result;
}

export function readPublicConfig(windowObject = globalThis.window) {
  const raw = windowObject?.OWEB_CONFIG ?? {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new TypeError("OWEB_CONFIG must be a plain object.");
  }

  const deploymentProfile = raw.deploymentProfile ?? "otya_ecosystem";
  if (typeof deploymentProfile !== "string" || !DEPLOYMENT_PROFILES.has(deploymentProfile)) {
    throw new TypeError("deploymentProfile must be otya_ecosystem; external-company installations are not supported.");
  }

  return Object.freeze({
    deploymentProfile,
    productName: cleanText(raw.productName, "Opoint", MAX_NAME_LENGTH, "productName"),
    tagline: cleanText(raw.tagline, "The Opoint browser workspace.", MAX_TAGLINE_LENGTH, "tagline")
  });
}
