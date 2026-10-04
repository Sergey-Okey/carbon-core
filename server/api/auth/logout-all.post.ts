import { createError } from 'h3'
import { bumpAccountSessionVersion } from '../../utils/authStorage'
import { clearOAuthSession, readOAuthSession } from '../../utils/oauth'
import { forgetSessionVersion } from '../../utils/sessionGuard'

/**
 * «Выйти на всех устройствах»: версия сессий аккаунта растёт, и все ранее
 * выданные куки — включая текущую — перестают проходить проверку.
 */
export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const version = await bumpAccountSessionVersion(session.id)
  forgetSessionVersion(session.id)
  clearOAuthSession(event)

  return { ok: true, sessionVersion: version }
})
