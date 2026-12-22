// Keep this query in sync with @include mobile in assets/styles/mixins.scss.
// The physical short side distinguishes a landscape phone from a wide tablet
// whose on-screen keyboard happens to shrink the visible viewport.
export const MOBILE_VIEWPORT_MEDIA =
  '(max-width: 767px), (max-width: 1100px) and (pointer: coarse) and (max-device-width: 500px), (max-width: 1100px) and (pointer: coarse) and (max-device-height: 500px)'

export function isMobileViewportNow(): boolean {
  if (typeof window === 'undefined') return false
  if (window.innerWidth < 768) return true
  if (typeof window.matchMedia !== 'function') return false
  return window.matchMedia(MOBILE_VIEWPORT_MEDIA).matches
}
