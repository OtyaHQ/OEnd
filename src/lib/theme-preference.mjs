// A light first visit, explicit user choices, and an opt-in system preference.
export const THEME_KEY = 'otya_theme'
export const THEME_EVENT = 'otya-theme-change'
export function normalizeTheme(value) {
  return value === 'dark' || value === 'system' || value === 'light' ? value : 'light'
}
export function resolveTheme(preference, deviceDark) {
  const mode = normalizeTheme(preference)
  return mode === 'system' ? (deviceDark ? 'dark' : 'light') : mode
}

// Keep this dependency-free and synchronous so the correct palette is applied
// before the page paints; no storage access is required for a usable website.
export const initialThemeScript = `(function () {
  var root = document.documentElement;
  var media = window.matchMedia('(prefers-color-scheme: dark)');
  var mode = 'light';
  function normalize(value) {
    return value === 'dark' || value === 'system' || value === 'light' ? value : 'light';
  }
  function read() {
    try { return normalize(window.localStorage.getItem('otya_theme')); }
    catch (_) { return 'light'; }
  }
  function apply() {
    var resolved = mode === 'system' ? (media.matches ? 'dark' : 'light') : mode;
    root.setAttribute('data-theme-preference', mode);
    root.setAttribute('data-theme', resolved);
    root.style.colorScheme = resolved;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#08265C' : '#F5FAFF');
  }
  mode = read();
  apply();
  document.addEventListener('DOMContentLoaded', apply, { once: true });
  media.addEventListener('change', function () { if (mode === 'system') apply(); });
  window.addEventListener('storage', function (event) {
    if (event.key === 'otya_theme' || event.key === null) { mode = read(); apply(); window.dispatchEvent(new Event('otya-theme-updated')); }
  });
  window.addEventListener('otya-theme-change', function (event) {
    mode = normalize(event.detail);
    try { window.localStorage.setItem('otya_theme', mode); } catch (_) {}
    apply();
    window.dispatchEvent(new Event('otya-theme-updated'));
  });
})();`
