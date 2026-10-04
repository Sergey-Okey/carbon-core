import { createError } from 'h3'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { clearOAuthSession, readOAuthSession } from '../utils/oauth'
import { isSessionCurrent } from '../utils/sessionGuard'

/**
 * Что проверяем на «свежесть» куки.
 *
 * Все прикладные маршруты — да. Внутри `/api/auth/` только те, что опираются на
 * уже выданную сессию: `session` (иначе погашенная кука молча оживёт, потому что
 * обработчик продлит её текущей версией) и `account`. Остальное — вход, выход,
 * колбэки провайдеров, сброс пароля — должно работать и с устаревшей кукой,
 * иначе человек с отозванной сессией не сможет даже войти заново.
 */
function needsSessionCheck(pathname: string) {
  if (!pathname.startsWith('/api/auth/')) return true
  return pathname === '/api/auth/session' || pathname.startsWith('/api/auth/account')
}

/**
 * Гасит куки, выданные до смены пароля или «выйти на всех устройствах».
 * Без базы (локальный демо-режим) проверять нечего, поэтому пропускаем.
 */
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
    // Авария базы не должна выкидывать людей из аккаунта.
    console.warn('[session] version check skipped', error)
    return
  }
  if (current) return

  clearOAuthSession(event)
  throw createError({ statusCode: 401, statusMessage: 'Session expired. Sign in again.' })
})
