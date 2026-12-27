/** Session claims are verified only after the HMAC has been checked. */
export const SESSION_PURPOSE = 'cof-session-v1'

export function validSessionVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function matchesSessionVersion(version: unknown, current: unknown): current is number {
  return validSessionVersion(version) && validSessionVersion(current) && version === current
}

export function validSessionProfile(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const profile = value as Record<string, unknown>
  return typeof profile.id === 'string' && profile.id.length > 0 &&
    typeof profile.email === 'string' && profile.email.length > 0 &&
    typeof profile.name === 'string' && typeof profile.avatar === 'string' &&
    ['local', 'google', 'yandex'].includes(String(profile.provider)) && validSessionVersion(profile.sv)
}

export function validSessionClaims(value: unknown, nowMs = Date.now()): boolean {
  if (!validSessionProfile(value)) return false
  const claims = value as Record<string, unknown>
  return claims.purpose === SESSION_PURPOSE && typeof claims.expiresAt === 'number' &&
    Number.isSafeInteger(claims.expiresAt) && claims.expiresAt * 1000 > nowMs
}
