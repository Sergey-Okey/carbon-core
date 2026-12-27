import { createError, getCookie, getHeader, getRequestURL } from 'h3'
import { allowedWebOrigins, permitsWebWrite } from '../utils/webOriginPolicy'

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export default defineEventHandler((event) => {
  if (!MUTATING.has(event.method)) return
  const pathname = event.path.split('?')[0]
  if (!pathname.startsWith('/api/')) return

  const allowed = allowedWebOrigins(
    String(process.env.SECURITY_ALLOWED_ORIGINS || ''),
    String(process.env.NUXT_PUBLIC_WEB_APP_URL || ''),
    process.env.NODE_ENV === 'production',
  )
  const authorization = String(getHeader(event, 'authorization') || '')
  if (permitsWebWrite({
    origin: getHeader(event, 'origin'), referer: getHeader(event, 'referer'),
    ownOrigin: getRequestURL(event).origin, allowed,
    hasCookie: Boolean(getCookie(event, 'cof_auth_session') || getCookie(event, 'cof_admin_session')),
    hasBearer: /^Bearer\s+\S+$/i.test(authorization),
  })) return
  throw createError({ statusCode: 403, statusMessage: 'Cross-origin write rejected' })
})
