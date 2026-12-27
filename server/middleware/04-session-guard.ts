import { createError } from 'h3'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { clearOAuthSession, readOAuthSession } from '../utils/oauth'
import { isSessionCurrent } from '../utils/sessionGuard'


function needsSessionCheck(pathname: string) {
  if (!pathname.startsWith('/api/auth/')) return true
  return pathname === '/api/auth/session' || pathname === '/api/auth/logout-all' ||
    pathname.startsWith('/api/auth/account')
}


export default defineEventHandler(async (event) => {
  const pathname = event.path.split('?')[0]
  if (!pathname.startsWith('/api/')) return
  if (!needsSessionCheck(pathname)) return
  if (!isAuthDatabaseConfigured()) return

  const session = readOAuthSession(event)
  if (!session) return

  // Only low-impact, high-frequency presence/cursor updates may use the short-lived
  // cache. All reads and business mutations must verify the live session version.
  const realtimeCursor = event.method === 'POST' && /^\/api\/boards\/[^/]+\/(cursor|presence)$/.test(pathname)
  let current: boolean
  try {
    current = await isSessionCurrent(session, !realtimeCursor)
  } catch {
    // Never let an unavailable revocation check authorize an authenticated request.
    throw createError({ statusCode: 503, statusMessage: 'Session verification is temporarily unavailable' })
  }
  if (current) return

  clearOAuthSession(event)
  throw createError({ statusCode: 401, statusMessage: 'Session expired. Sign in again.' })
})
