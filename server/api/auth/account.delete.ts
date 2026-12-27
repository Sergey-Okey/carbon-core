import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { clearOAuthSession, readOAuthSession } from '../../utils/oauth'
import { deleteAccount } from '../../utils/authStorage'
import { forgetSessionVersion } from '../../utils/sessionGuard'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  requireAccountMutationBinding(event, session.id)
  await deleteAccount(session.id)
  forgetSessionVersion(session.id)
  clearOAuthSession(event)
  return { success: true }
})
