// Preserve explicitly configured legacy credentials while allowing separate,
// least-privileged tester distribution service accounts and Secrets Store bindings.
export async function resolveDistributionCredential(env) {
  const binding = env.FIREBASE_APP_DISTRIBUTION_SERVICE_ACCOUNT_JSON ?? env.FCM_SERVICE_ACCOUNT_JSON
  if (binding == null) return null
  const value = typeof binding === 'string' ? binding : typeof binding.get === 'function' ? await binding.get() : null
  if (typeof value !== 'string' || !value.trim()) return null
  return value.trim()
}
