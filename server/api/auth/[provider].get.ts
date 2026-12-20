import { getQuery, getRouterParam, sendRedirect } from 'h3'
import { TERMS_VERSION } from '../../../shared/legal'
import { createAuthorizationUrl, isOAuthProvider } from '../../utils/oauth'

export default defineEventHandler((event) => {
  const provider = getRouterParam(event, 'provider')
  if (!isOAuthProvider(provider)) {
    throw createError({ statusCode: 404, statusMessage: 'Unknown OAuth provider' })
  }
  const query = getQuery(event)
  const termsVersion =
    query.acceptedTerms === 'true' && query.termsVersion === TERMS_VERSION
      ? query.termsVersion
      : ''
  const client = query.client === 'mobile' ? 'mobile' : 'web'
  try {
    return sendRedirect(event, createAuthorizationUrl(event, provider, termsVersion, client))
  } catch {
    return sendRedirect(
      event,
      client === 'mobile' ? 'cofboard://auth-callback?error=provider' : '/auth?oauthError=provider'
    )
  }
})
