export type LimitFamily = 'realtime' | 'auth' | 'api' | 'shell'

/**
 * Realtime board paths: the client polls the active board every 750 ms (250 ms
 * without SSE) and posts a cursor update every 32 ms while dragging, so this family
 * legitimately reaches a few thousand requests per minute for a single user.
 * Endpoint-level limits above already count these per session.
 */
const REALTIME_PATTERNS = [
  /^\/api\/boards\/[^/]+$/,
  /^\/api\/boards\/[^/]+\/(cursor|presence|live)$/,
  /^\/api\/boards\/invites$/,
  /^\/api\/sync$/,
]

function envNumber(name: string, fallback: number) {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

export function limitFamily(pathname: string): LimitFamily {
  if (!pathname.startsWith('/api/')) return 'shell'
  if (pathname.startsWith('/api/auth/')) return 'auth'
  if (REALTIME_PATTERNS.some((pattern) => pattern.test(pathname))) return 'realtime'
  return 'api'
}

/**
 * Global per-IP safety net that sits above the per-endpoint limits. Values are
 * deliberately generous: the net exists to stop floods, not to police normal use.
 */
export function resolveGlobalLimit(pathname: string) {
  const family = limitFamily(pathname)
  const perMinute: Record<LimitFamily, number> = {
    realtime: envNumber('RATE_LIMIT_REALTIME_PER_MIN', 2400),
    auth: envNumber('RATE_LIMIT_AUTH_PER_MIN', 120),
    api: envNumber('RATE_LIMIT_API_PER_MIN', 600),
    shell: envNumber('RATE_LIMIT_SHELL_PER_MIN', 300),
  }
  return { family, scope: `global:${family}`, limit: perMinute[family], windowMs: 60_000 }
}

/** Local load tests only: limits stay on in production no matter what the env says. */
export function rateLimitsDisabled() {
  return process.env.NODE_ENV !== 'production' && process.env.RATE_LIMIT_DISABLED === '1'
}

export const BODY_LIMITS = {
  default: envNumber('BODY_LIMIT_BYTES', 1_048_576),
  large: envNumber('BODY_LIMIT_LARGE_BYTES', 8_388_608),
}

/** Workspace snapshots and sync payloads are legitimately larger than the API default. */
export function bodyLimitFor(pathname: string) {
  const isLarge = /^\/api\/backup(\/|$)/.test(pathname) || pathname === '/api/sync'
  return isLarge ? BODY_LIMITS.large : BODY_LIMITS.default
}
