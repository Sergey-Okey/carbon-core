import { createError } from 'h3'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { clearOAuthSession, readOAuthSession } from '../utils/oauth'
import { isSessionCurrent } from '../utils/sessionGuard'


function needsSessionCheck(pathname: string) {
  if (!pathname.startsWith('/api/auth/')) return true
  return pathname === '/api/auth/session' || pathname.startsWith('/api/auth/account')
}


export default defineEventHandler(async (event) => {
  const pathname = event.path.split('?')[0]
  if (!pathname.startsWith('/api/')) return
  if (!needsSessionCheck(pathname)) return
  if (!isAuthDatabaseConfigured()) return

  const session = readOAuthSession(event)
  if (!session) return

  let current = false
  try {
    current = await isSessionCurrent(session)
  } catch (error) {
    
    console.warn('[session] version check skipped', error)
    return
  }
  if (current) return

  clearOAuthSession(event)
  throw createError({ statusCode: 401, statusMessage: 'Session expired. Sign in again.' })
})
