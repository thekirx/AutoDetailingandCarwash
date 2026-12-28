/**
 * Staff screens use the fixed Daylight design (navy chrome, light work area), so they always run in the light
 * theme. Otherwise a saved "dark" choice from the public site switched on the dark theme's pale text over
 * Daylight's light boxes, and headings disappeared (dark-mode accessibility walk, 25 Dec).
 * Returns the theme to force for a path, or undefined to follow the visitor's choice.
 */
export function forcedThemeFor(pathname = '') {
  return pathname === '/operations' || pathname.startsWith('/operations/') ? 'light' : undefined
}
