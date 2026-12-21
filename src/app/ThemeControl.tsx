'use client'

import { useSyncExternalStore } from 'react'
import { THEME_EVENT, normalizeTheme, resolveTheme, type ThemePreference } from '@/lib/theme-preference.mjs'

function subscribe(notify: () => void) {
  window.addEventListener('otya-theme-updated', notify)
  return () => window.removeEventListener('otya-theme-updated', notify)
}
function currentPreference() {
  return normalizeTheme(document.documentElement.getAttribute('data-theme-preference'))
}
function serverPreference(): ThemePreference { return 'light' }

export default function ThemeControl({ compact = false }: { compact?: boolean }) {
  const mode = useSyncExternalStore(subscribe, currentPreference, serverPreference)
  function change(value: string) {
    const preference = normalizeTheme(value)
    // Also work when the synchronous bootstrap was blocked by browser policy.
    const root = document.documentElement
    const resolved = resolveTheme(preference, window.matchMedia('(prefers-color-scheme: dark)').matches)
    root.setAttribute('data-theme-preference', preference)
    root.setAttribute('data-theme', resolved)
    root.style.colorScheme = resolved
    try { window.localStorage.setItem('otya_theme', preference) } catch {}
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: preference }))
    window.dispatchEvent(new Event('otya-theme-updated'))
  }
  return <label className={`otya-theme-control ${compact ? 'otya-theme-compact' : ''}`}>
    <span className={compact ? 'sr-only' : 'text-xs font-bold'}>Appearance</span>
    <select aria-label="Appearance" value={mode} onChange={event => change(event.target.value)}>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
      <option value="system">Device</option>
    </select>
  </label>
}
