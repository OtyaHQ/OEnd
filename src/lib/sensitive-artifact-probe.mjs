const SENSITIVE_FILE_SUFFIX = /\.(?:(?:sql|sqlite3?|db|dump|bak|backup|old|orig)(?:\.(?:gz|bz2|xz))?|zip|tar\.gz|tgz|7z|rar|pem|key|p12|pfx|jks|keystore|tfstate(?:\.backup)?)$/i
const SENSITIVE_FILE_NAME = /(?:^|\/)(?:id_(?:rsa|dsa|ecdsa|ed25519)|credentials(?:\.json)?|service-account(?:-key)?\.json|terraform\.tfstate(?:\.backup)?|\.npmrc|\.pypirc)(?:$|\/)/i
const DOTENV_PATH = /(?:^|\/)\.env(?:\.[^/]+)?(?:\/|$)/i
const SOURCE_CONTROL_PATH = /(?:^|\/)(?:\.git|\.svn|\.hg)(?:\/|$)/i
const COMMON_ADMIN_PROBE_PATH = /(?:^|\/)(?:wp-admin|wp-login\.php|xmlrpc\.php|phpmyadmin)(?:\/|$)/i

/**
 * Detect well-known requests for backup/database artifacts and exposed
 * configuration or signing material. These files are never served by Otya's
 * public web router. Return a 404 before passing such requests into OpenNext.
 */
export function isSensitiveArtifactProbePath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.length > 4096) return true

  let decoded = pathname
  try {
    // Decode repeatedly to stop common double/triple-encoded probe bypasses.
    // Reject a still-encoded layer after the bounded pass rather than passing
    // an ambiguous path to a downstream router.
    for (let depth = 0; depth < 4; depth += 1) {
      const next = decodeURIComponent(decoded)
      if (next === decoded) break
      decoded = next
      if (depth === 3 && /%[0-9a-f]{2}/i.test(decoded)) return true
    }
  } catch {
    // Malformed percent-encoding has no legitimate public-route purpose.
    return true
  }

  const normalized = decoded.replace(/\\/g, '/').toLowerCase()
  if (normalized.includes('\0')) return true

  return SENSITIVE_FILE_SUFFIX.test(normalized)
    || SENSITIVE_FILE_NAME.test(normalized)
    || DOTENV_PATH.test(normalized)
    || SOURCE_CONTROL_PATH.test(normalized)
    || COMMON_ADMIN_PROBE_PATH.test(normalized)
}
