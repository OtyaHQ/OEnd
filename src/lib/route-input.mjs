// Keep public URLs stable while bounding normalization to linear time.
export function slugifyBlogTitle(title) {
  const normalized = title.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-')
  let start = 0
  let end = normalized.length
  while (start < end && normalized[start] === '-') start++
  while (end > start && normalized[end - 1] === '-') end--
  return normalized.slice(start, Math.min(end, start + 80))
}

// Return only a canonical, same-origin path. No scheme-relative locations,
// backslashes, or URL-parser-ignored control characters are accepted.
export function safeAfterAuthPath(requested, origin) {
  if (typeof requested !== 'string') return null
  const value = requested.trim()
  if (!value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) return null
  try {
    const parsed = new URL(value, origin)
    if (parsed.origin !== origin || parsed.pathname.startsWith('//')) return null
    return parsed.pathname + parsed.search + parsed.hash
  } catch {
    return null
  }
}

export function isAdminPath(destination) {
  const path = destination.split(/[?#]/, 1)[0]
  return path === '/admin' || path.startsWith('/admin/')
}
