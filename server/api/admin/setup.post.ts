import { timingSafeEqual } from 'node:crypto'
import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isAuthDatabaseConfigured } from '../../utils/authStorage'
import { countAdmins, createAdmin, getAdminSessionVersion } from '../../utils/adminStorage'
import { setAdminSession } from '../../utils/adminAuth'

const LOGIN_SHAPE = /^[A-Za-z0-9_.-]{3,32}$/
const MIN_PASSWORD = 12

function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export default defineEventHandler(async (event) => {
  if (!isAuthDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Admin database is not configured' })
  }
  enforceRateLimit(event, 'admin:setup', 10, 15 * 60 * 1000)

  const expectedToken = String(process.env.ADMIN_SETUP_TOKEN || '').trim()
  if (!expectedToken) {
    throw createError({ statusCode: 503, statusMessage: 'Admin setup is disabled' })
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

  // Токен проверяется до countAdmins: без него нельзя узнать, создан ли админ.
  if (!tokenMatches(setupToken, expectedToken)) {
    throw createError({ statusCode: 401, statusMessage: 'Неверный код установки' })
  }
  if ((await countAdmins()) > 0) {
    throw createError({ statusCode: 409, statusMessage: 'Admin already exists' })
  }
  if (!LOGIN_SHAPE.test(login)) {
    throw createError({ statusCode: 400, statusMessage: 'Логин: 3–32 символа, буквы, цифры, _ . -' })
  }
  if (password.length < MIN_PASSWORD) {
    throw createError({ statusCode: 400, statusMessage: `Пароль не короче ${MIN_PASSWORD} символов` })
  }

  const admin = await createAdmin(login, password)
  if (!admin) {
    throw createError({ statusCode: 503, statusMessage: 'Не удалось создать админа' })
  }
  const sessionVersion = await getAdminSessionVersion(admin.login)
  if (sessionVersion === null) {
    throw createError({ statusCode: 503, statusMessage: 'Admin session is not available' })
  }
  setAdminSession(event, admin.login, sessionVersion)
  return { admin: { login: admin.login }, created: true }
})
