import { getOAuthProviders } from '../../utils/oauth'
import { getPublicSiteKey } from '../../utils/turnstile'

export default defineEventHandler(() => ({
  ...getOAuthProviders(),
  turnstileSiteKey: getPublicSiteKey(),
}))
