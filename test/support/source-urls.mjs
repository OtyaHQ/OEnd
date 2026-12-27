// Parse URL tokens in source assertions rather than accepting arbitrary substring matches.
// This is a test helper, not an application URL validator.
function sourceUrls(source) {
  return Array.from(source.matchAll(/https?:\/\/[^\s"'`<>{}()]+/g), ([literal]) => {
    try { return new URL(literal) } catch { return null }
  }).filter(Boolean)
}

export function hasSourceUrl(source, expected) {
  const href = new URL(expected).href
  return sourceUrls(source).some(url => url.href === href)
}

export function hasSourceUrlPrefix(source, expected) {
  const prefix = new URL(expected)
  return sourceUrls(source).some(url => url.origin === prefix.origin && url.pathname.startsWith(prefix.pathname))
}

export function hasSourceOrigin(source, expected) {
  return sourceUrls(source).some(url => url.origin === new URL(expected).origin)
}
