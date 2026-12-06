import { countAdmins } from '../../utils/adminStorage'
import { isAuthDatabaseConfigured } from '../../utils/authStorage'
import { readAdminSession } from '../../utils/adminAuth'

export default defineEventHandler(async (event) => {
  const session = await readAdminSession(event)
  const setupEnabled = isAuthDatabaseConfigured() && Boolean(process.env.ADMIN_SETUP_TOKEN)
  const setupRequired = setupEnabled ? (await countAdmins()) === 0 : false
  if (!session) {
    return { authenticated: false, login: null, setupRequired, setupEnabled }
  }
  return {
    authenticated: true,
    login: session.login,
    expiresAt: new Date(session.exp * 1000).toISOString(),
    setupRequired: false,
    setupEnabled,
  }
})
