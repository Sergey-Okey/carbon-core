import type { H3Event } from 'h3'
import { createError, getHeader } from 'h3'

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

let cachedOrigins: Set<string> | null = null

function normalizeOrigin(value: string) {
  try {
    const url = new URL(value)
    return `${url.protocol}//${url.host}`
  } catch {
    return ''
  }
}

function allowedOrigins() {
  if (cachedOrigins) return cachedOrigins
  const configured = String(process.env.SECURITY_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const webAppUrl = String(process.env.NUXT_PUBLIC_WEB_APP_URL || '').trim()
  if (webAppUrl) configured.push(webAppUrl)
  if (process.env.NODE_ENV !== 'production') {
    configured.push('http://127.0.0.1:3005', 'http://localhost:3005', 'http://127.0.0.1:3000', 'http://localhost:3000')
  }
  cachedOrigins = new Set(configured.map(normalizeOrigin).filter(Boolean))
  return cachedOrigins
}

function requestOrigin(event: H3Event) {
  const direct = normalizeOrigin(String(getHeader(event, 'origin') || ''))
  if (direct) return direct
  const referer = String(getHeader(event, 'referer') || '')
  return referer ? normalizeOrigin(referer) : ''
}

/**
 * Session cookies are SameSite=Lax, so cross-site writes already lose them. This
 * checks the browser-declared origin as well: a mismatched Origin/Referer on a
 * mutating API call is rejected. Requests without either header stay allowed,
 * because payment and webhook callbacks are server-to-server.
 */
export default defineEventHandler((event) => {
  if (!MUTATING.has(event.method)) return

  const pathname = event.path.split('?')[0]
  if (!pathname.startsWith('/api/')) return

  const origin = requestOrigin(event)
  if (!origin) return

  const host = String(getHeader(event, 'host') || '')
  if (host && origin.endsWith(`//${host}`)) return
  if (allowedOrigins().has(origin)) return

  throw createError({ statusCode: 403, statusMessage: 'Cross-origin write rejected' })
})
