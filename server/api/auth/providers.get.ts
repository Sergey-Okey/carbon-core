import { getOAuthProviders } from '../../utils/oauth'
import { isAuthDatabaseConfigured } from '../../utils/authStorage'
import { getPublicSiteKey } from '../../utils/turnstile'

export default defineEventHandler(() => ({
  ...getOAuthProviders(),
  turnstileSiteKey: getPublicSiteKey(),
  emailAvailable: isAuthDatabaseConfigured(),
}))
