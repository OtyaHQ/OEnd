const DEPLOYMENT_PROFILES = new Set(["otya_ecosystem"]);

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
    productName: "Atlas",
    tagline: "The Atlas business workspace."
  });
}
