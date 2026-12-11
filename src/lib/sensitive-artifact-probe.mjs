const SENSITIVE_FILE_SUFFIX = /\.(?:(?:sql|sqlite3?|db|dump|bak|backup|old|orig)(?:\.(?:gz|bz2|xz))?|zip|tar\.gz|tgz|7z|rar)$/i
const DOTENV_PATH = /(?:^|\/)\.env(?:\.[^/]+)?(?:\/|$)/i
const SOURCE_CONTROL_PATH = /(?:^|\/)(?:\.git|\.svn|\.hg)(?:\/|$)/i
const COMMON_ADMIN_PROBE_PATH = /(?:^|\/)(?:wp-admin|wp-login\.php|xmlrpc\.php|phpmyadmin)(?:\/|$)/i

/**
 * Detect well-known requests for backup/database artifacts and exposed
 * configuration paths. These files are never served by Otya's public web
 * router. Return a 404 before passing such requests into OpenNext.
 */
export function isSensitiveArtifactProbePath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return true

  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    // Malformed percent-encoding has no legitimate public-route purpose.
    return true
  }

  const normalized = decoded.replace(/\\/g, '/').toLowerCase()
  if (normalized.includes('\0')) return true

  return SENSITIVE_FILE_SUFFIX.test(normalized)
    || DOTENV_PATH.test(normalized)
    || SOURCE_CONTROL_PATH.test(normalized)
    || COMMON_ADMIN_PROBE_PATH.test(normalized)
}
