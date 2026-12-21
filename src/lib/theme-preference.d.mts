export type ThemePreference = 'light' | 'dark' | 'system'
export const THEME_KEY: 'otya_theme'
export const THEME_EVENT: 'otya-theme-change'
export function normalizeTheme(value: unknown): ThemePreference
export function resolveTheme(preference: unknown, deviceDark: boolean): 'light' | 'dark'
export const initialThemeScript: string
