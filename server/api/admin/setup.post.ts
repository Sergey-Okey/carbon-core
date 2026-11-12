import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isAuthDatabaseConfigured } from '../../utils/authStorage'
import { countAdmins, createAdmin } from '../../utils/adminStorage'
import { setAdminSession } from '../../utils/adminAuth'

const LOGIN_SHAPE = /^[A-Za-z0-9_.-]{3,32}$/
const MIN_PASSWORD = 12

export default defineEventHandler(async (event) => {
  if (!isAuthDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Admin database is not configured' })
  }
  enforceRateLimit(event, 'admin:setup', 10, 15 * 60 * 1000)

  const expectedToken = String(process.env.ADMIN_SETUP_TOKEN || '').trim()
  if (!expectedToken) {
    throw createError({ statusCode: 503, statusMessage: 'Admin setup is disabled' })
  }
  if ((await countAdmins()) > 0) {
    throw createError({ statusCode: 409, statusMessage: 'Admin already exists' })
  }

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }
  const source = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const login = typeof source.login === 'string' ? source.login.trim() : ''
  const password = typeof source.password === 'string' ? source.password : ''
  const setupToken = typeof source.setupToken === 'string' ? source.setupToken.trim() : ''

  if (!LOGIN_SHAPE.test(login)) {
    throw createError({ statusCode: 400, statusMessage: 'Логин: 3–32 символа, буквы, цифры, _ . -' })
  }
  if (setupToken !== expectedToken) {
    throw createError({ statusCode: 403, statusMessage: 'Неверный код установки' })
  }
  if (password.length < MIN_PASSWORD) {
    throw createError({ statusCode: 400, statusMessage: `Пароль не короче ${MIN_PASSWORD} символов` })
  }

  const admin = await createAdmin(login, password)
  if (!admin) {
    throw createError({ statusCode: 503, statusMessage: 'Не удалось создать админа' })
  }
  setAdminSession(event, admin.login)
  return { admin: { login: admin.login }, created: true }
})
