import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { TERMS_VERSION } from '../../shared/legal'
import type { H3Event } from 'h3'
import { authLinkOrigin } from './authLinkOrigin'
import { deleteCookie, getCookie, getRequestHeader, getRequestURL, setCookie } from 'h3'
import { upgradeAvatarUrl } from '~/utils/avatarUrl'
import { SESSION_PURPOSE, validSessionClaims, validSessionProfile } from './sessionTokenPolicy'
import { assertStrongSessionSecret } from './authStorage'

export type OAuthProvider = 'google' | 'yandex'
export type AuthProvider = OAuthProvider | 'local'
export type OAuthClient = 'web' | 'mobile'

export const MOBILE_OAUTH_REDIRECT = 'cofboard://auth-callback'
const handoffPurpose = 'mobile-oauth'
const handoffTtlSeconds = 120
const oauthStageTimeoutMs = 10_000

export type OAuthProfile = {
  id: string
  
  code?: string
  email: string
  name: string
  avatar: string
  provider: AuthProvider
  createdAt?: string
}


export type SessionProfile = OAuthProfile & { sv?: number }

const stateCookie = 'cof_oauth_state'
const sessionCookie = 'cof_auth_session'

const sessionMaxAgeSeconds = (() => {
  const days = Number(process.env.AUTH_SESSION_DAYS || 14)
  const safeDays = Number.isFinite(days) ? Math.floor(days) : 14
  return Math.max(1, Math.min(365, safeDays)) * 24 * 60 * 60
})()

function getProviderCredentials(provider: OAuthProvider) {
  const config = useRuntimeConfig()
  return provider === 'google'
    ? { clientId: config.googleClientId.trim(), clientSecret: config.googleClientSecret.trim() }
    : { clientId: config.yandexClientId.trim(), clientSecret: config.yandexClientSecret.trim() }
}

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return value === 'google' || value === 'yandex'
}

function hasStrongSessionSecret() {
  try {
    assertStrongSessionSecret(useRuntimeConfig().authSessionSecret)
    return true
  } catch {
    return false
  }
}

export function getOAuthProviders() {
  const config = useRuntimeConfig()
  const hasSessionSecret = hasStrongSessionSecret()
  return {
    google: hasSessionSecret && Boolean(config.googleClientId && config.googleClientSecret),
    yandex: hasSessionSecret && Boolean(config.yandexClientId && config.yandexClientSecret),
  }
}

function getCallbackUrl(event: H3Event, provider: OAuthProvider) {
  const origin = authLinkOrigin(event)
  return `${origin}/api/auth/${provider}/callback`
}

export function createAuthorizationUrl(
  event: H3Event,
  provider: OAuthProvider,
  termsVersion = '',
  client: OAuthClient = 'web'
) {
  const credentials = getProviderCredentials(provider)
  if (!credentials.clientId || !credentials.clientSecret || !getOAuthProviders()[provider]) {
    throw createError({ statusCode: 503, statusMessage: 'OAuth provider is not configured' })
  }

  const callbackUrl = getCallbackUrl(event, provider)
  const state = randomBytes(32).toString('hex')
  setCookie(
    event,
    stateCookie,
    `${provider}:${state}:${termsVersion}:${client}`,
    cookieOptions(event, 600)
  )

  if (provider === 'google') {
    return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: credentials.clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    })}`
  }

  return `https://oauth.yandex.ru/authorize?${new URLSearchParams({
    client_id: credentials.clientId,
    redirect_uri: callbackUrl,
    response_type: 'code',
    state,
  })}`
}

export function readOAuthClient(event: H3Event): OAuthClient {
  const raw = getCookie(event, stateCookie) || ''
  return raw.endsWith(':mobile') ? 'mobile' : 'web'
}

export function mobileOAuthRedirect(query: Record<string, string>): string {
  return `${MOBILE_OAUTH_REDIRECT}?${new URLSearchParams(query).toString()}`
}

export function validateOAuthState(
  event: H3Event,
  provider: OAuthProvider,
  state: string
): { termsVersion: string; client: OAuthClient } {
  const expected = getCookie(event, stateCookie)
  deleteCookie(event, stateCookie, cookieOptions(event, 0))
  if (!expected) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid OAuth state' })
  }
  const separator = expected.indexOf(':')
  const second = expected.indexOf(':', separator + 1)
  if (separator < 0 || second < 0) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid OAuth state' })
  }
  const expectedProvider = expected.slice(0, separator)
  const expectedState = expected.slice(separator + 1, second)
  const rest = expected.slice(second + 1)
  const clientSeparator = rest.lastIndexOf(':')
  const termsVersion = clientSeparator >= 0 ? rest.slice(0, clientSeparator) : rest
  const client: OAuthClient =
    clientSeparator >= 0 && rest.slice(clientSeparator + 1) === 'mobile' ? 'mobile' : 'web'
  if (expectedProvider !== provider || !expectedState || expectedState !== state) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid OAuth state' })
  }
  return {
    termsVersion: termsVersion === TERMS_VERSION ? termsVersion : '',
    client,
  }
}

export async function exchangeOAuthCode(
  event: H3Event,
  provider: OAuthProvider,
  code: string
): Promise<OAuthProfile> {
  const credentials = getProviderCredentials(provider)
  const callbackUrl = getCallbackUrl(event, provider)
  const tokenUrl =
    provider === 'google' ? 'https://oauth2.googleapis.com/token' : 'https://oauth.yandex.ru/token'
  const tokenResponse = await fetch(tokenUrl, {
    method: 'POST',
    signal: AbortSignal.timeout(oauthStageTimeoutMs),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: callbackUrl,
    }),
  })
  if (!tokenResponse.ok) throw createError({ statusCode: 401, statusMessage: 'OAuth exchange failed' })

  const token = (await tokenResponse.json()) as { access_token?: string }
  if (!token.access_token) throw createError({ statusCode: 401, statusMessage: 'OAuth token missing' })

  if (provider === 'google') {
    const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      signal: AbortSignal.timeout(oauthStageTimeoutMs),
      headers: { authorization: `Bearer ${token.access_token}` },
    })
    if (!response.ok) throw createError({ statusCode: 401, statusMessage: 'OAuth profile request failed' })
    const profile = (await response.json()) as {
      sub?: string
      email?: string
      email_verified?: boolean
      name?: string
      picture?: string
    }
    if (profile.email_verified !== true) {
      throw createError({ statusCode: 401, statusMessage: 'OAuth email must be verified' })
    }
    return normalizeProfile(
      provider,
      profile.sub,
      profile.email,
      profile.name,
      upgradeAvatarUrl(profile.picture || '')
    )
  }

  const response = await fetch('https://login.yandex.ru/info?format=json', {
    signal: AbortSignal.timeout(oauthStageTimeoutMs),
    headers: { authorization: `OAuth ${token.access_token}` },
  })
  if (!response.ok) throw createError({ statusCode: 401, statusMessage: 'OAuth profile request failed' })
  const profile = (await response.json()) as {
    id?: string
    default_email?: string
    emails?: string[]
    real_name?: string
    display_name?: string
    default_avatar_id?: string
  }
  const avatar = profile.default_avatar_id
    ? upgradeAvatarUrl(
        `https://avatars.yandex.net/get-yapic/${profile.default_avatar_id}/islands-200`
      )
    : ''
  const yandexEmail =
    profile.default_email ||
    (Array.isArray(profile.emails) ? profile.emails.find((item) => item.includes('@')) : '') ||
    ''
  return normalizeProfile(
    provider,
    profile.id,
    yandexEmail,
    profile.real_name || profile.display_name,
    avatar
  )
}

function normalizeProfile(
  provider: OAuthProvider,
  id?: string,
  email?: string,
  name?: string,
  avatar?: string
): OAuthProfile {
  if (!id || !email) throw createError({ statusCode: 401, statusMessage: 'OAuth profile incomplete' })
  return { id: `${provider}:${id}`, email, name: name || email.split('@')[0], avatar: avatar || '', provider }
}

function createSessionToken(profile: OAuthProfile, sessionVersion = 0): string {
  const sessionProfile: SessionProfile = {
    ...profile,
    avatar: profile.avatar.length <= 1024 ? profile.avatar : '',
    sv: Math.max(0, Math.floor(sessionVersion)),
  }
  const payload = Buffer.from(JSON.stringify({
    ...sessionProfile,
    purpose: SESSION_PURPOSE,
    expiresAt: Math.floor(Date.now() / 1000) + sessionMaxAgeSeconds,
  })).toString('base64url')
  return `${payload}.${sign(payload)}`
}

export function sessionTokenFor(profile: OAuthProfile, sessionVersion = 0): string {
  return createSessionToken(profile, sessionVersion)
}

export function createMobileHandoffToken(
  profile: OAuthProfile,
  sessionVersion = 0
): string {
  const sessionProfile: SessionProfile = {
    ...profile,
    avatar: profile.avatar.length <= 1024 ? profile.avatar : '',
    sv: Math.max(0, Math.floor(sessionVersion)),
  }
  const payload = Buffer.from(
    JSON.stringify({
      purpose: handoffPurpose,
      expiresAt: Math.floor(Date.now() / 1000) + handoffTtlSeconds,
      profile: sessionProfile,
    })
  ).toString('base64url')
  return `${payload}.${sign(payload)}`
}

export function readMobileHandoffToken(token: string): SessionProfile | null {
  if (!hasStrongSessionSecret()) return null
  const [payload, signature, extra] = String(token || '').split('.')
  if (!payload || !signature || extra !== undefined) return null
  if (!safeEqual(signature, sign(payload))) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      purpose?: string
      expiresAt?: number
      profile?: SessionProfile
    }
    if (parsed.purpose !== handoffPurpose || !parsed.profile || !validSessionProfile(parsed.profile)) return null
    if (typeof parsed.expiresAt !== 'number' || !Number.isSafeInteger(parsed.expiresAt) || parsed.expiresAt * 1000 <= Date.now()) return null
    return parsed.profile
  } catch {
    return null
  }
}

export function setOAuthSession(event: H3Event, profile: OAuthProfile, sessionVersion = 0) {
  setCookie(
    event,
    sessionCookie,
    createSessionToken(profile, sessionVersion),
    cookieOptions(event, sessionMaxAgeSeconds),
  )
}

export function readOAuthSession(event: H3Event): SessionProfile | null {
  if (!hasStrongSessionSecret()) return null
  const authorization = String(getRequestHeader(event, 'authorization') || '')
  const bearer = authorization.toLowerCase().startsWith('bearer ')
    ? authorization.slice(7).trim()
    : ''
  const raw = bearer || getCookie(event, sessionCookie)
  if (!raw) return null
  const [payload, signature, extra] = raw.split('.')
  if (!payload || !signature || extra !== undefined || !safeEqual(signature, sign(payload))) return null
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return validSessionClaims(parsed) ? parsed as SessionProfile : null
  } catch {
    return null
  }
}

export function clearOAuthSession(event: H3Event) {
  deleteCookie(event, sessionCookie, cookieOptions(event, 0))
}

function sign(payload: string) {
  const secret = assertStrongSessionSecret(useRuntimeConfig().authSessionSecret)
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

function cookieOptions(event: H3Event, maxAge: number) {
  const requestUrl = getRequestURL(event)
  const forwardedProto = String(getRequestHeader(event, 'x-forwarded-proto') || '')
    .split(',')[0]
    ?.trim()
  const configuredOrigin = useRuntimeConfig().public.webAppUrl.trim()
  const secure =
    requestUrl.protocol === 'https:' ||
    forwardedProto === 'https' ||
    configuredOrigin.startsWith('https:')

  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge,
  }
}
