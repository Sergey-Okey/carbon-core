import { getQuery, getRouterParam, sendRedirect } from 'h3'
import { sendWelcomeRegistrationMail } from '../../../utils/authMail'
import { getAccountSessionVersion, upsertOAuthAccount } from '../../../utils/authStorage'
import {
  createMobileHandoffToken,
  exchangeOAuthCode,
  isOAuthProvider,
  mobileOAuthRedirect,
  readOAuthClient,
  setOAuthSession,
  validateOAuthState,
} from '../../../utils/oauth'

export default defineEventHandler(async (event) => {
  const provider = getRouterParam(event, 'provider')
  const query = getQuery(event)
  const client = readOAuthClient(event)
  if (
    !isOAuthProvider(provider) ||
    typeof query.code !== 'string' ||
    typeof query.state !== 'string'
  ) {
    return sendRedirect(
      event,
      client === 'mobile' ? mobileOAuthRedirect({ error: 'invalid' }) : '/auth?oauthError=invalid'
    )
  }

  try {
    const { termsVersion, client: authorizedClient } = validateOAuthState(
      event,
      provider,
      query.state
    )
    const { user, created } = await upsertOAuthAccount(
      await exchangeOAuthCode(event, provider, query.code),
      termsVersion
    )
    if (authorizedClient === 'mobile') {
      const handoff = createMobileHandoffToken(
        user,
        (await getAccountSessionVersion(user.id)) ?? 0
      )
      if (created) {
        void sendWelcomeRegistrationMail({ name: user.name, email: user.email })
      }
      return sendRedirect(event, mobileOAuthRedirect({ handoff, provider }))
    }
    setOAuthSession(event, user, (await getAccountSessionVersion(user.id)) ?? 0)
    if (created) {
      void sendWelcomeRegistrationMail({ name: user.name, email: user.email })
    }
    const welcomeQuery = created ? '&welcome=1' : ''
    return sendRedirect(event, `/app?oauth=success&refresh=1${welcomeQuery}`)
  } catch (error) {
    const statusCode =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : 0
    // Raw upstream errors can contain credentials, request details or account data.
    console.error('[auth] oauth callback failed', { provider, statusCode: Number.isInteger(statusCode) && statusCode > 0 ? statusCode : 500 })
    const reason =
      statusCode === 402
        ? 'subscription'
        : statusCode === 403
          ? 'terms'
          : statusCode === 401
            ? 'provider'
            : statusCode === 400
              ? 'invalid'
              : 'failed'

    if (client === 'mobile') {
      return sendRedirect(event, mobileOAuthRedirect({ error: reason }))
    }

    const targetPath =
      reason === 'subscription' || reason === 'terms' ? '/register' : '/auth'
    return sendRedirect(event, `${targetPath}?oauthError=${reason}`)
  }
})
