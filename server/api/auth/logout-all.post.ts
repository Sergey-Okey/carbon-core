import { createError } from 'h3'
import { bumpAccountSessionVersion } from '../../utils/authStorage'
import { clearOAuthSession, readOAuthSession } from '../../utils/oauth'
import { forgetSessionVersion } from '../../utils/sessionGuard'
import { validSessionVersion } from '../../utils/sessionTokenPolicy'


export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (!session || !validSessionVersion(session.sv)) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })

  const version = await bumpAccountSessionVersion(session.id, session.sv)
  forgetSessionVersion(session.id)
  clearOAuthSession(event)

  return { ok: true, sessionVersion: version }
})
