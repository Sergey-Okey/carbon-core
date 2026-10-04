import { getHeader } from 'h3'
import { enforceRateLimit } from '../utils/rateLimit'
import { rateLimitsDisabled, resolveGlobalLimit } from '../utils/requestLimits'

const IGNORED_SHELL_PREFIXES = [
  '/_nuxt/',
  '/__nuxt',
  '/@',
  '/images/',
  '/favicon',
  '/app.ico',
  '/site.webmanifest',
  '/robots.txt',
  '/sitemap.xml',
]

/**
 * Global per-IP net for every request, above the per-endpoint limits. Only HTML
 * documents eat the shell budget: assets, HMR traffic and static files are not a
 * user-triggered flood and would otherwise drain the allowance on first paint.
 */
export default defineEventHandler((event) => {
  if (rateLimitsDisabled()) return

  const pathname = event.path.split('?')[0]
  if (!pathname.startsWith('/api/')) {
    if (process.env.NODE_ENV !== 'production') return
    if (IGNORED_SHELL_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return
    if (!String(getHeader(event, 'accept') || '').includes('text/html')) return
  }

  const { scope, limit, windowMs } = resolveGlobalLimit(pathname)
  enforceRateLimit(event, scope, limit, windowMs)
})
