import { MAX_TIMI_VISION_BODY } from './timiVision'

export type LimitFamily = 'realtime' | 'auth' | 'api' | 'shell'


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


export function rateLimitsDisabled() {
  return process.env.NODE_ENV !== 'production' && process.env.RATE_LIMIT_DISABLED === '1'
}

export const BODY_LIMITS = {
  default: envNumber('BODY_LIMIT_BYTES', 1_048_576),
  large: envNumber('BODY_LIMIT_LARGE_BYTES', 8_388_608),
}


export function bodyLimitFor(pathname: string) {
  // 1.5 MB image + base64 expansion, only on the authenticated image endpoint.
  if (pathname === '/api/ai/vision') return Math.min(BODY_LIMITS.large, MAX_TIMI_VISION_BODY)
  const isLarge = /^\/api\/backup(\/|$)/.test(pathname) || pathname === '/api/sync'
  return isLarge ? BODY_LIMITS.large : BODY_LIMITS.default
}
