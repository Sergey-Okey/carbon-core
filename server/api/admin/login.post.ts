import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isAuthDatabaseConfigured } from '../../utils/authStorage'
import { verifyAdminPassword, getAdminSessionVersion } from '../../utils/adminStorage'
import { setAdminSession } from '../../utils/adminAuth'

export default defineEventHandler(async (event) => {
  if (!isAuthDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Admin database is not configured' })
  }
  enforceRateLimit(event, 'admin:login', 10, 15 * 60 * 1000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }
  const source = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const login = typeof source.login === 'string' ? source.login.trim() : ''
  const password = typeof source.password === 'string' ? source.password : ''
  if (!login || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Логин и пароль обязательны' })
  }

  const admin = await verifyAdminPassword(login, password)
  if (!admin) {
    throw createError({ statusCode: 401, statusMessage: 'Неверный логин или пароль' })
  }
  const sessionVersion = await getAdminSessionVersion(admin.login)
  if (sessionVersion === null) {
    throw createError({ statusCode: 503, statusMessage: 'Admin session is not available' })
  }
  setAdminSession(event, admin.login, sessionVersion)
  return { admin: { login: admin.login, lastLoginAt: admin.lastLoginAt } }
})
