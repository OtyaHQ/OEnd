// Remote Config is a legacy presentation adapter, not a business authority.
// An explicit false disables the reader and publisher without deleting credentials.
export function legacyFirebaseConfigEnabled(env) {
  return env.FIREBASE_REMOTE_CONFIG_ENABLED !== 'false'
}

export async function readOptionalRemoteConfigCache(read) {
  try {
    return await read()
  } catch {
    // A cache outage must not turn an optional integration into an API outage.
    return null
  }
}
